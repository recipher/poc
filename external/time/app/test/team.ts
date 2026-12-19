import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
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
import { timeToolsAs } from "./tools.ts";

type Worker = (typeof seededWorkers)[number];

/** The sentence every Team result carries, as the spec words it. */
export const leaveOnly =
  "This covers Leave only, not Absence or parental leave. Team shows everyone who's off.";

/** What a Team Tool answers a User who is nobody's Approver. */
export const nobodyToApproveFor = {
  status: 200,
  refusal: {
    reason: "refused",
    message:
      "The User isn't an Approver of any Worker, so Time has no Team for them. Tell them so.",
  },
};

/**
 * What a test of a Team Tool stands on, in its file's own test database:
 * Workers on no Account, each one case's; the Types a Team Tool tells
 * apart, offered in the Default Policy (call `offerTypes` first); and the
 * Tools as an Approver of some of those Workers.
 */
export async function teamFixtures() {
  const db = await testDb<DB>();
  const alice = {
    id: "auth0|alice",
    name: "Alice",
    email: "alice@example.com",
  };
  const time = createTimeData(db);
  const policies = createPoliciesData(db, alice, memoryPublisher());
  /** Time off as an Approver writes it. */
  const approver = createTimeOffData(db, alice, memoryPublisher());

  // Employed all of 2026 and 2027, in no Country Policy.
  const unused = seededWorkers.filter(
    ({ name, leavingDate, startDate }) =>
      !["Sanne Visser", "Kenji Watanabe"].includes(name) &&
      leavingDate === null &&
      startDate < "2026-01-01",
  );
  let next = 0;

  /** Time off as `worker` writes their own. */
  const timeOffOf = (worker: Worker) =>
    createTimeOffData(
      db,
      { id: `auth0|${worker.id}`, name: worker.name, email: worker.email },
      memoryPublisher(),
    );

  /** Adds a Type, offered in the Default Policy as `settings`. */
  async function offered(
    name: string,
    family: "leave" | "absence",
    settings: TypeSettings,
  ) {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(id, added.value.id, settings);
    return added.value;
  }

  return {
    db,
    alice,
    approver,
    offered,
    /** A Worker no other case of the file has. */
    aWorker: () => unused[(next += 1)]!,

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

    /** Approves the request `id` of `worker`, as their Approver. */
    async approved(worker: Worker, id: string, on: string) {
      const decided = await approver.decideTimeOff(
        { id, workerId: worker.id, decision: "approved" },
        on,
      );
      if (!decided.ok) throw new Error(`Refused: ${JSON.stringify(decided)}`);
    },

    /**
     * Time's Tools on `today` as a User who is an Approver of each of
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
