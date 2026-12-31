import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher, type Publisher } from "@poc/events/server";
import { type ApproverKind, canApproveAs } from "@poc/fga/approvers";
import type { Grants } from "@poc/fga/testing";

import type { DB, WorkerCopies } from "../../db/types.ts";
import type { NewTimeOff } from "../data/own-time-off.server.ts";
import { createPoliciesData } from "../data/policies.server.ts";
import { createTimeOffData } from "../data/time-off.server.ts";
import { createTimeData } from "../data/workers.server.ts";
import { addDays } from "../lib/days.ts";
import {
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import type { ApprovalStep } from "../lib/approval-steps.ts";
import { setApprovalWorkflow } from "./approval-workflow.ts";
import { timeToolsAs } from "./tools.ts";
import { setUpDay } from "./set-up-day.ts";
import { decideAsShown } from "../../db/decide-as-shown.ts";

export type Worker = Pick<WorkerCopies, "id" | "name" | "email">;

export const leaveOnly =
  "This covers Leave only, not Absence or parental leave. Team shows everyone who's off.";

/** As {@link leaveOnly}, for the requests waiting. */
export const requestsLeaveOnly =
  "This covers Leave only, not Absence or parental leave. Team's Requests lists those too.";

/** Who a request waits for under the default Approval workflow. */
export const anyApprover =
  "a Workforce manager, an HR manager, the Account Owner or the HR team";

export const nobodyToApproveFor = {
  status: 200,
  refusal: {
    reason: "refused",
    message:
      "The User isn't an Approver of any Worker, so Time has no Team for them. Tell them so.",
  },
};

export const authorOf = (worker: Worker) => ({
  id: `auth0|${worker.id}`,
  name: worker.name,
  email: worker.email,
});

/** What the User who owns `worker`'s Worker holds, with Time's Tools. */
export const ownerGrants = (worker: Worker): Grants => ({
  "app:time": ["can_use_tools"],
  [`worker:${worker.id}`]: ["can_view", "owner"],
});

/**
 * What a test of one of Time's Tools stands on, in its file's own test
 * database: a Worker made for each case, the Types the Tools tell apart,
 * offered in the Default Policy (call `offerTypes` first, or `offered`),
 * and the Tools as the User who owns a Worker, an Approver or an
 * Administrator.
 */
export async function toolFixtures() {
  const db = await testDb<DB>();
  const owner = await testDb<DB>({ owner: true });
  const alice = {
    id: "auth0|alice",
    name: "Alice",
    email: "alice@example.com",
  };
  const time = createTimeData(db);
  const policies = createPoliciesData(db, alice, memoryPublisher());
  /** Time off as an Approver writes it. */
  const approver = createTimeOffData(db, alice, memoryPublisher());

  let made = 0;
  /**
   * A Worker of the case's own, the same as every other but for their id,
   * name and email: employed since 2020 and still, on no Account, in a
   * Country with no Holidays, no Country Policy and a Monday-to-Friday
   * Working week, so what a case finds of them is its own doing.
   */
  async function aWorker(): Promise<Omit<WorkerCopies, "version">> {
    made += 1;
    const number = String(made).padStart(4, "0");
    const worker = {
      id: `01KH0000000000000000WK${number}`,
      name: `Worker ${number}`,
      role: "Apprentice",
      status: "Active",
      location: "Nukuʻalofa",
      country: "TO" as const,
      region: null as string | null,
      email: `worker${number}@example.com`,
      startDate: "2020-01-06",
      leavingDate: null as string | null,
      serviceDate: null as string | null,
      accountId: null as string | null,
      payGroupId: null as string | null,
      archived: false,
    };
    await owner
      .insertInto("workerCopies")
      .values({ ...worker, version: 1 })
      .execute();
    return worker;
  }

  /** Time off as `worker` writes their own, announced to `publisher`. */
  const timeOffOf = (
    worker: Worker,
    publisher: Publisher<TimeEvent> = memoryPublisher(),
  ) => createTimeOffData(db, authorOf(worker), publisher);

  /** Adds a Type, offered in the Default Policy as `settings`. */
  async function offered(
    name: string,
    family: "leave" | "absence",
    settings: TypeSettings,
  ) {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(id, added.value.id, settings, setUpDay);
    return added.value;
  }

  /**
   * Time's Tools on `today` as the User who owns `worker`'s Worker, with
   * `grants` (`ownerGrants` unless given), what they write announced to
   * `published`.
   */
  const toolsForOwner = (
    worker: Worker,
    today: string,
    {
      grants = ownerGrants(worker),
      published,
    }: { grants?: Grants; published?: Publisher<TimeEvent> } = {},
  ) =>
    timeToolsAs(time, {
      email: worker.email,
      grants,
      policies,
      timeOff: timeOffOf(worker, published),
      today,
    });

  return {
    db,
    owner,
    alice,
    time,
    policies,
    approver,
    timeOffOf,
    offered,
    aWorker,
    toolsForOwner,

    /** What `request_leave`'s card says to `worker` on `today` of `input`. */
    async cardOf(
      worker: Worker,
      input: { typeId: string; firstDay: string; lastDay: string },
      today: string,
    ) {
      const answered = await toolsForOwner(worker, today).run(
        "request_leave",
        input,
        { step: "propose" },
      );
      if (answered.status !== 200 || !("proposal" in answered)) {
        throw new Error(`Answered ${JSON.stringify(answered)}`);
      }
      return answered.proposal.summary;
    },

    /** Annual leave, maternity leave for an Arrival, and Sickness. */
    async offerTypes() {
      return {
        annual: await offered("Annual leave", "leave", {
          approval: true,
          backdating: "none",
          counting: {
            per: "leaveYear",
            allowance: 25,
            carryOver: noCarryOver,
          },
        }),
        maternity: await offered("Maternity leave", "leave", {
          approval: true,
          backdating: "unlimited",
          counting: {
            per: "arrival",
            unit: "weeks",
            allowance: 52,
            allowanceForSeveral: null,
            window: {
              opensWeeksBefore: 11,
              closes: { count: 1, unit: "years" },
            },
            mostBlocks: 1,
          },
        }),
        sickness: await offered("Sickness", "absence", {
          approval: false,
          backdating: "unlimited",
          counting: doesNotCount,
        }),
      };
    },

    /** Adds `worker`'s own Time off on `on`, failing the case if it's refused. */
    async added(
      worker: Worker,
      input: Omit<NewTimeOff, "workerId" | "startsAfternoon" | "endsMorning"> &
        Partial<NewTimeOff>,
      on: string,
    ) {
      const result = await timeOffOf(worker).addTimeOff(
        {
          workerId: worker.id,
          startsAfternoon: false,
          endsMorning: false,
          ...input,
        },
        on,
      );
      if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
      return result.value;
    },

    /**
     * Asks for a day of the Type with `typeId` for `worker` on each of
     * the first `count` days from `from` that take one, on `on`.
     */
    async daysAdded(
      worker: Worker,
      typeId: string,
      { from, count, on }: { from: string; count: number; on: string },
    ) {
      let made = 0;
      for (let day = from; made < count; day = addDays(day, 1)) {
        const result = await timeOffOf(worker).addTimeOff(
          {
            workerId: worker.id,
            typeId,
            firstDay: day,
            lastDay: day,
            startsAfternoon: false,
            endsMorning: false,
          },
          on,
        );
        if (result.ok) made += 1;
      }
    },

    /** Gives `worker` a name `characters` long in Time's Copy. */
    async longNamed(worker: Worker, characters: number) {
      await db
        .updateTable("workerCopies")
        .set({ name: "字".repeat(characters) })
        .where("id", "=", worker.id)
        .execute();
    },

    /**
     * Leaves Time's Copy of `worker` with the email of an Owner before, as
     * until the Event of a change of Owner arrives.
     */
    async emailLags(worker: Worker) {
      await db
        .updateTable("workerCopies")
        .set({ email: "owner-before@example.com" })
        .where("id", "=", worker.id)
        .execute();
    },

    /**
     * Archives `worker` in Time's Copy alone, so that, unlike a Worker
     * Event's Archiving, their requests stay Requested.
     */
    async archived(worker: Worker) {
      await db
        .updateTable("workerCopies")
        .set({ archived: true })
        .where("id", "=", worker.id)
        .execute();
    },

    /** Approves the request `id` of `worker`, as their Approver sees it now. */
    async approved(worker: Worker, id: string, on: string) {
      const found = await approver.ownTimeOff(worker.id, id, on);
      const occasion = (await approver.occasions(worker.id, on)).find(
        ({ id }) => id === found?.timeOff.occasionId,
      );
      const decided = await decideAsShown(
        approver,
        {
          id,
          workerId: worker.id,
          decision: "approved",
          ...(occasion && { occasionVersion: occasion.version }),
        },
        on,
      );
      if (!decided.ok) throw new Error(`Refused: ${JSON.stringify(decided)}`);
    },

    /** Overrides the step the request `id` of `worker` is at, as an Administrator. */
    async overridden(worker: Worker, id: string, reason: string, on: string) {
      const decided = await decideAsShown(
        approver,
        {
          id,
          workerId: worker.id,
          decision: "approved",
          reason,
          roles: { own: false, kinds: [], overrides: true },
        },
        on,
      );
      if (!decided.ok) throw new Error(`Refused: ${JSON.stringify(decided)}`);
    },

    /** Moves `worker` to an Account of their own whose requests pass `steps`. */
    async onAccountWith(worker: Worker, steps: readonly ApprovalStep[]) {
      const account = {
        id: worker.id.replace("WK", "AW"),
        name: `${worker.name}'s Account`,
      };
      await owner
        .insertInto("accountCopies")
        .values({ ...account, country: "TO", archived: false, version: 1 })
        .execute();
      await owner
        .updateTable("workerCopies")
        .set({ accountId: account.id })
        .where("id", "=", worker.id)
        .execute();
      await setApprovalWorkflow(owner, account.id, steps);
      return account;
    },

    /** Time's Tools on `today` as someone else, who is `kind` alone to `worker`. */
    toolsAsApprover(worker: Worker, kind: ApproverKind, today: string) {
      return timeToolsAs(time, {
        email: "another@example.com",
        grants: {
          "app:time": ["can_use_tools"],
          [`worker:${worker.id}`]: [
            "can_view",
            "can_manage_time",
            "can_decide_time",
            canApproveAs[kind],
          ],
        },
        policies,
        timeOff: approver,
        today,
      });
    },

    /**
     * Time's Tools on `today` as a User who is a Workforce manager of each of
     * `workers`, and owns the Worker `own`, if given, whose time they
     * manage but never decide (ADR 0071).
     */
    toolsFor(workers: readonly Worker[], today: string, own?: Worker) {
      const grants: Grants = { "app:time": ["can_use_tools"] };
      for (const { id } of workers) {
        grants[`worker:${id}`] = [
          "can_view",
          "can_manage_time",
          "can_decide_time",
          "can_approve_as_workforce_manager",
        ];
      }
      if (own) {
        grants[`worker:${own.id}`] = ["can_view", "owner", "can_manage_time"];
      }
      return timeToolsAs(time, {
        email: own?.email ?? "approver@example.com",
        grants,
        policies,
        timeOff: approver,
        today,
      });
    },

    /** The same as an Administrator, who owns the Worker `own`, if given. */
    toolsForAdministrator(today: string, own?: Worker) {
      return timeToolsAs(time, {
        email: own?.email ?? "administrator@example.com",
        grants: {
          "platform:poc": ["administrator"],
          "app:time": ["can_view", "can_use_tools"],
          ...(own && {
            [`worker:${own.id}`]: ["can_view", "owner", "can_manage_time"],
          }),
        },
        policies,
        timeOff: approver,
        today,
      });
    },
  };
}

/** The result of a Tool's run that gave one. */
export async function resultOf<Result = Record<string, unknown>>(
  ran: Promise<{ status: number } & Record<string, unknown>>,
): Promise<Result> {
  const answered = await ran;
  if (answered.status !== 200 || !("result" in answered)) {
    throw new Error(`Answered ${JSON.stringify(answered)}`);
  }
  return answered.result as Result;
}
