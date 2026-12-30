// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent, TimeOffDetail } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { decideAsShown } from "../../db/decide-as-shown.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import {
  type ApprovalStep,
  type ApproverRoles,
  currentStepOf,
} from "../lib/approval-steps.ts";
import { addDays } from "../lib/days.ts";
import { doesNotCount, noCarryOver } from "../lib/policies.ts";
import { historyLines } from "../lib/time-off-history.ts";
import { setApprovalWorkflow } from "../test/approval-workflow.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const person = (name: string) => ({
  id: `auth0|${name.toLowerCase()}`,
  name,
  email: `${name.toLowerCase()}@example.com`,
});
const priya = person("Priya");
const hana = person("Hana");
const johnny = person("Johnny");
const wes = person("Wes");

const no = { own: false, kinds: [], overrides: false } as const;
const manager: ApproverRoles = { ...no, kinds: ["workforce_manager"] };
const hr: ApproverRoles = { ...no, kinds: ["hr_manager"] };
/** The Account Owner, whom FGA says is every kind but our HR team. */
const accountOwner: ApproverRoles = {
  ...no,
  kinds: ["workforce_manager", "hr_manager", "account_owner"],
};
const administrator: ApproverRoles = { ...no, overrides: true };

const managerThenHr: ApprovalStep[] = [
  { approvers: [{ kind: "workforce_manager" }] },
  { approvers: [{ kind: "hr_manager" }] },
];

const today = "2026-06-15";
let publisher = memoryPublisher<TimeEvent>();
const as = (author: typeof priya) => createTimeOffData(db, author, publisher);
beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
});

const named = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
/** On Brightside Homes, whose workflow each test sets. */
const kenji = named("Kenji Watanabe");
const brightside = kenji.accountId!;
const unallocated = seededWorkers.find(({ accountId }) => !accountId)!;

const types: Record<"annual" | "sick" | "short", string> = {
  annual: "",
  sick: "",
  short: "",
};

beforeAll(async () => {
  // Each test takes weeks of its own, more than he has left.
  await owner
    .updateTable("workerCopies")
    .set({ leavingDate: null })
    .where("id", "=", kenji.id)
    .execute();
  const policies = createPoliciesData(db, priya, memoryPublisher());
  const { id: defaultId } = await policies.defaultPolicy();
  for (const [key, name, family, unit] of [
    ["annual", "Annual leave", "leave", "days"],
    ["sick", "Sickness", "absence", "days"],
    ["short", "Dependants leave", "leave", "hours"],
  ] as const) {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    types[key] = added.value.id;
    await policies.setPolicyType(
      defaultId,
      added.value.id,
      {
        approval: true,
        backdating: "none",
        counting:
          unit === "hours"
            ? {
                per: "leaveYear",
                unit,
                allowance: 40 * 60,
                carryOver: noCarryOver,
              }
            : doesNotCount,
      },
      setUpDay,
    );
  }
});

/**
 * Asks for Time off, as the Worker, from the next Monday that's free, and
 * with every day of it a Working day.
 */
let weeks = 0;
const nextMonday = () => addDays(today, 7 * ++weeks);
async function asked({
  worker = kenji,
  typeId = types.annual,
  days = 1,
  half = false,
} = {}): Promise<{ id: string; workerId: string }> {
  const monday = nextMonday();
  const added = await as(wes).addTimeOff(
    {
      workerId: worker.id,
      typeId,
      firstDay: monday,
      lastDay: addDays(monday, days - 1),
      startsAfternoon: false,
      endsMorning: half,
    },
    today,
  );
  if (added.ok && added.value.days === days - (half ? 0.5 : 0)) {
    return { id: added.value.id, workerId: worker.id };
  }
  if (!added.ok && added.failure !== "noWorkingDays") {
    throw new Error(added.failure);
  }
  return asked({ worker, typeId, days, half });
}
type Asked = Awaited<ReturnType<typeof asked>>;

const approve = (
  author: typeof priya,
  request: Asked,
  roles: ApproverRoles,
  reason?: string,
) =>
  decideAsShown(
    as(author),
    { ...request, decision: "approved", roles, ...(reason && { reason }) },
    today,
  );
const read = async ({ id, workerId }: Asked) =>
  (await as(wes).ownTimeOff(workerId, id, today))!;
/** Whom it waits for, or its state once it waits for nobody. */
const waitsFor = async (request: Asked) => {
  const { timeOff, approval } = await read(request);
  return timeOff.state === "requested"
    ? currentStepOf(approval)?.approvers
    : timeOff.state;
};
/** What its History says, newest first, without the dates. */
const history = async (request: Asked) =>
  historyLines((await read(request)).history).map(({ words, reason }) => [
    words.replace(/,? \d+ \w+ \d{4}/, ""),
    ...(reason ? [reason] : []),
  ]);

/**
 * What each Event says, oldest first, but for what every Time off Event
 * does: all else it holds, so nothing more of the steps can go unseen.
 */
const announced = () =>
  publisher.published.map(({ detail }) => {
    const { id, by, timeOff, typeName, unit, ...rest } =
      detail as TimeOffDetail;
    expect([id, by, typeName, unit]).not.toContain(undefined);
    return { state: timeOff.state, ...rest };
  });

const everyKind = [
  "workforce_manager",
  "hr_manager",
  "account_owner",
  "hr_team",
];

describe("the steps a request is given", () => {
  it("are its Account's own, its first until it's passed", async () => {
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    const request = await asked();
    expect(await waitsFor(request)).toEqual(["workforce_manager"]);

    // What the workflow becomes is for requests made after.
    await setApprovalWorkflow(owner, brightside, [managerThenHr[1]!]);
    expect(await waitsFor(request)).toEqual(["workforce_manager"]);
    expect(await waitsFor(await asked())).toEqual(["hr_manager"]);
  });

  it("are the default's where the Account has none, or went back to it", async () => {
    await setApprovalWorkflow(owner, brightside, null);
    const request = await asked();
    expect(await waitsFor(request)).toEqual(everyKind);
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    expect(await waitsFor(request)).toEqual(everyKind);
  });

  it("are the default's for an Unallocated Worker, and while the Account is Archived", async () => {
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    expect(await waitsFor(await asked({ worker: unallocated }))).toEqual(
      everyKind,
    );
    const archive = (archived: boolean) =>
      owner
        .updateTable("accountCopies")
        .set({ archived })
        .where("id", "=", brightside)
        .execute();
    await archive(true);
    expect(await waitsFor(await asked())).toEqual(everyKind);
    await archive(false);
    expect(await waitsFor(await asked())).toEqual(["workforce_manager"]);
  });

  it("are the Account's own for Absence that needs approval, which passes them all", async () => {
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    const request = await asked({ typeId: types.sick });
    expect(await waitsFor(request)).toEqual(["workforce_manager"]);
    await approve(priya, request, manager);
    expect(await waitsFor(request)).toEqual(["hr_manager"]);
    await approve(hana, request, hr);
    expect(await waitsFor(request)).toBe("approved");
  });

  it("are the default's for Absence that needs approval where the Account has none", async () => {
    await setApprovalWorkflow(owner, brightside, null);
    const request = await asked({ typeId: types.sick });
    expect(await waitsFor(request)).toEqual(everyKind);
  });

  it("count a step for a Type of Absence for that alone", async () => {
    await setApprovalWorkflow(owner, brightside, [
      { approvers: [{ kind: "hr_manager" }], typeIds: [types.sick] },
      managerThenHr[0]!,
    ]);
    expect(await waitsFor(await asked({ typeId: types.sick }))).toEqual([
      "hr_manager",
    ]);
    expect(await waitsFor(await asked())).toEqual(["workforce_manager"]);
  });

  it("read as the default's for a request without a copy, as one from before steps", async () => {
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    const request = await asked();
    await owner
      .updateTable("timeOff")
      .set({ approvalSteps: null, atStepSince: null })
      .where("id", "=", request.id)
      .execute();
    expect(await waitsFor(request)).toEqual(everyKind);
    await approve(priya, request, manager);
    expect(await waitsFor(request)).toBe("approved");
  });

  it.each([
    [
      "a Half day short of a step's length",
      { days: 3, half: true },
      "approved",
    ],
    ["a step's length", { days: 3 }, ["hr_manager"]],
  ])("count %s", async (_, days, then) => {
    await setApprovalWorkflow(owner, brightside, [
      managerThenHr[0]!,
      { ...managerThenHr[1]!, atLeastDays: 3 },
    ]);
    for (const typeId of [types.annual, types.short]) {
      const request = await asked({ ...days, typeId });
      await approve(priya, request, manager);
      expect(await waitsFor(request)).toEqual(then);
    }
  });
});

describe("passing steps", () => {
  beforeEach(() => setApprovalWorkflow(owner, brightside, managerThenHr));

  it("stays Requested until the last is passed, each step one Change by its roles", async () => {
    const request = await asked();

    expect(await approve(priya, request, manager)).toMatchObject({
      ok: true,
      value: { state: "requested" },
    });
    expect(await waitsFor(request)).toEqual(["hr_manager"]);
    expect(await approve(hana, request, hr)).toMatchObject({
      ok: true,
      value: { state: "approved" },
    });

    expect(await history(request)).toEqual([
      ["Approved by Hana"],
      ["Priya approved it. It then waited for an HR manager."],
      ["Requested by Wes"],
    ]);
    expect((await read(request)).approval.passes).toMatchObject([
      { step: 0, by: priya },
      { step: 1, by: hana },
    ]);
  });

  it.each(["annual", "sick"] as const)(
    "announces each once, with whom it waits for and who passed it, for %s",
    async (type) => {
      const request = await asked({ typeId: types[type] });
      expect(announced()).toEqual([
        {
          state: "requested",
          workerName: "Kenji Watanabe",
          approval: {
            waitsFor: ["workforce_manager"],
            passedBy: [],
            reason: "asked",
          },
        },
      ]);

      await approve(priya, request, manager);
      expect(announced().slice(1)).toEqual([
        {
          state: "requested",
          workerName: "Kenji Watanabe",
          before: {},
          approval: {
            waitsFor: ["hr_manager"],
            passedBy: [priya],
            reason: "step_passed",
          },
        },
      ]);

      await approve(hana, request, hr);
      expect(announced().slice(2)).toEqual([
        {
          state: "approved",
          workerName: "Kenji Watanabe",
          before: { state: "requested" },
        },
      ]);
    },
  );

  it("announces an override as a step passed, its reason the Change's alone", async () => {
    const request = await asked();
    await approve(johnny, request, administrator, "Priya is away");
    await approve(johnny, request, administrator, "Hana is away");

    expect(announced().slice(1)).toEqual([
      {
        state: "requested",
        workerName: "Kenji Watanabe",
        before: {},
        reason: "Priya is away",
        approval: {
          waitsFor: ["hr_manager"],
          passedBy: [johnny],
          reason: "step_passed",
        },
      },
      {
        state: "approved",
        workerName: "Kenji Watanabe",
        before: { state: "requested" },
        reason: "Hana is away",
      },
    ]);
  });

  it("announces no approval once Declined", async () => {
    const request = await asked();
    await approve(priya, request, manager);
    await decideAsShown(
      as(hana),
      { ...request, decision: "declined", roles: hr },
      today,
    );
    expect(announced().slice(2)).toEqual([
      {
        state: "declined",
        workerName: "Kenji Watanabe",
        before: { state: "requested" },
      },
    ]);
  });

  it("refuses someone the step doesn't name, saying whom it's for", async () => {
    const request = await asked();
    expect(await approve(hana, request, hr)).toEqual({
      ok: false,
      failure: "notYours",
      why: "notNamed",
      waitsFor: ["workforce_manager"],
    });
    expect(await waitsFor(request)).toEqual(["workforce_manager"]);
  });

  it("refuses anyone a second step, the Account Owner included, by their User id", async () => {
    const request = await asked();
    await approve(priya, request, accountOwner);
    expect(
      await approve(
        { ...priya, email: "new@example.com" },
        request,
        accountOwner,
      ),
    ).toMatchObject({ ok: false, failure: "notYours", why: "passedEarlier" });
    expect(await waitsFor(request)).toEqual(["hr_manager"]);
  });

  it("refuses anyone their own", async () => {
    const request = await asked();
    expect(
      await approve(wes, request, { ...administrator, own: true }, "I need it"),
    ).toMatchObject({ ok: false, failure: "notYours", why: "own" });
  });

  it("ends at a Decline, whatever the step", async () => {
    const request = await asked();
    await approve(priya, request, manager);
    await decideAsShown(
      as(hana),
      { ...request, decision: "declined", reason: "Too busy", roles: hr },
      today,
    );
    expect(await waitsFor(request)).toBe("declined");
    expect((await history(request))[0]).toEqual([
      "Declined by Hana",
      "Too busy",
    ]);
    expect(await approve(hana, request, hr)).toEqual({
      ok: false,
      failure: "notRequested",
    });
  });

  it.each(["approved", "declined"] as const)(
    "refuses one %s for a step it has left, saying who acted and whom it waits for",
    async (decision) => {
      const request = await asked();
      const { shown } = await read(request);
      await approve(priya, request, manager);

      expect(
        await as(johnny).decideTimeOff(
          { ...request, shown, decision, roles: accountOwner },
          today,
        ),
      ).toEqual({
        ok: false,
        failure: "stepLeft",
        by: "Priya",
        waitsFor: ["hr_manager"],
      });
      expect(await waitsFor(request)).toEqual(["hr_manager"]);
    },
  );
});

describe("an Administrator's Approval override", () => {
  beforeEach(() => setApprovalWorkflow(owner, brightside, managerThenHr));

  it("needs a reason, to approve or decline", async () => {
    const request = await asked();
    for (const decision of ["approved", "declined"] as const) {
      for (const reason of [undefined, "  "]) {
        expect(
          await decideAsShown(
            as(johnny),
            {
              ...request,
              decision,
              roles: administrator,
              ...(reason !== undefined && { reason }),
            },
            today,
          ),
        ).toEqual({ ok: false, failure: "reasonNeeded" });
      }
    }
  });

  it("passes one step, and they may override the next, each with its reason", async () => {
    const request = await asked();
    await approve(johnny, request, administrator, " Priya is away ");
    expect(await waitsFor(request)).toEqual(["hr_manager"]);
    await approve(johnny, request, administrator, "So is Hana");
    expect(await waitsFor(request)).toBe("approved");

    expect((await history(request)).slice(0, 2)).toEqual([
      ["Johnny approved it in place of an HR manager", "So is Hana"],
      [
        "Johnny approved it in place of a Workforce manager. It then waited for an HR manager.",
        "Priya is away",
      ],
    ]);
    expect((await read(request)).approval.passes[1]).toMatchObject({
      by: johnny,
      overrode: { reason: "So is Hana" },
    });
  });

  it("declines in place of the step's approvers", async () => {
    const request = await asked();
    await decideAsShown(
      as(johnny),
      {
        ...request,
        decision: "declined",
        reason: "Nobody is here to cover",
        roles: administrator,
      },
      today,
    );
    expect((await history(request))[0]).toEqual([
      "Johnny declined it in place of a Workforce manager",
      "Nobody is here to cover",
    ]);
  });

  it("isn't one, and needs no reason, where the step names a role they hold", async () => {
    const request = await asked();
    await approve(johnny, request, { ...manager, overrides: true });
    expect((await history(request))[0]).toEqual([
      "Johnny approved it. It then waited for an HR manager.",
    ]);
  });
});

describe("recording Time off for a Worker", () => {
  const extra = { startsAfternoon: false, endsMorning: false };
  /** Records it, from the next free Monday, as `author`. */
  async function recorded(
    author: typeof priya,
    recording: { roles: ApproverRoles; reason?: string },
    { days = 1, typeId = types.annual, firstDay = nextMonday() } = {},
  ) {
    const added = await as(author).addTimeOff(
      {
        workerId: kenji.id,
        typeId,
        firstDay,
        lastDay: addDays(firstDay, days - 1),
        ...extra,
      },
      today,
      { recording },
    );
    if (!added.ok) return added.failure;
    return { id: added.value.id, workerId: kenji.id };
  }
  const made = (result: Awaited<ReturnType<typeof recorded>>) => {
    if (typeof result === "string") throw new Error(result);
    return result;
  };

  it("passes the first step where it names the recorder, who can't pass the next", async () => {
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    const request = made(await recorded(priya, { roles: accountOwner }));
    expect(await waitsFor(request)).toEqual(["hr_manager"]);
    expect(await history(request)).toEqual([
      ["Priya recorded and approved it. It then waited for an HR manager."],
    ]);
    expect(await approve(priya, request, accountOwner)).toMatchObject({
      failure: "notYours",
      why: "passedEarlier",
    });
    expect(await approve(hana, request, hr)).toMatchObject({ ok: true });
    expect(await waitsFor(request)).toBe("approved");
  });

  it("approves it where its only step names the recorder", async () => {
    await setApprovalWorkflow(owner, brightside, null);
    const request = made(await recorded(priya, { roles: manager }));
    expect(await waitsFor(request)).toBe("approved");
    expect(await history(request)).toEqual([["Recorded by Priya"]]);
  });

  it("leaves it waiting at the first step where that names others, days gone included", async () => {
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    const request = made(
      await recorded(hana, { roles: hr }, { firstDay: "2026-06-01" }),
    );
    expect(await waitsFor(request)).toEqual(["workforce_manager"]);
    expect(await history(request)).toEqual([
      ["Recorded by Hana. It then waited for a Workforce manager."],
    ]);
  });

  it("asks an Administrator the first step doesn't name why, and overrides that alone", async () => {
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    const firstDay = nextMonday();
    for (const reason of [undefined, "  "]) {
      expect(
        await recorded(
          johnny,
          { roles: administrator, ...(reason && { reason }) },
          { firstDay },
        ),
      ).toBe("reasonNeeded");
    }
    const request = made(
      await recorded(
        johnny,
        { roles: administrator, reason: "Priya is away" },
        { firstDay },
      ),
    );
    expect(await waitsFor(request)).toEqual(["hr_manager"]);
    expect(await history(request)).toEqual([
      [
        "Johnny recorded and approved it in place of a Workforce manager. It then waited for an HR manager.",
        "Priya is away",
      ],
    ]);
    expect((await read(request)).approval.passes).toMatchObject([
      { overrode: { reason: "Priya is away" } },
    ]);
  });

  it("is announced once, asking the step it then waits at", async () => {
    // One of the two is a Working day, whichever Monday is a Holiday.
    const twoDays = { days: 2 };
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    made(await recorded(priya, { roles: manager }, twoDays));
    made(await recorded(hana, { roles: hr }, twoDays));
    made(
      await recorded(
        johnny,
        { roles: administrator, reason: "Priya is away" },
        twoDays,
      ),
    );
    await setApprovalWorkflow(owner, brightside, null);
    made(await recorded(priya, { roles: manager }, twoDays));

    const workerName = "Kenji Watanabe";
    expect(announced()).toEqual([
      {
        state: "requested",
        workerName,
        approval: {
          waitsFor: ["hr_manager"],
          passedBy: [priya],
          reason: "step_passed",
        },
      },
      {
        state: "requested",
        workerName,
        approval: {
          waitsFor: ["workforce_manager"],
          passedBy: [],
          reason: "asked",
        },
      },
      {
        state: "requested",
        workerName,
        reason: "Priya is away",
        approval: {
          waitsFor: ["hr_manager"],
          passedBy: [johnny],
          reason: "step_passed",
        },
      },
      { state: "approved", workerName },
    ]);
  });

  it("asks an Administrator the step names nothing, and keeps no reason", async () => {
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    const request = made(
      await recorded(johnny, {
        roles: { ...manager, overrides: true },
        reason: "Not needed",
      }),
    );
    expect(await history(request)).toEqual([
      ["Johnny recorded and approved it. It then waited for an HR manager."],
    ]);
  });

  it("lets the Worker change or withdraw it while it waits, though it began further back than they could ask", async () => {
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    const request = made(
      await recorded(
        priya,
        { roles: manager },
        { firstDay: "2026-05-11", days: 3 },
      ),
    );
    const change = (firstDay: string, lastDay: string) =>
      as(wes).changeOwnTimeOff(
        { ...request, firstDay, lastDay, ...extra },
        today,
      );
    expect(await change("2026-05-08", "2026-05-13")).toMatchObject({
      failure: "tooFarBack",
    });
    expect(await change("2026-05-11", "2026-05-12")).toMatchObject({
      ok: true,
    });
    expect(await as(wes).cancelOwnTimeOff(request, today)).toMatchObject({
      ok: true,
    });
    expect((await history(request))[0]).toEqual(["Withdrawn by Wes"]);
  });
});

describe("correcting Approved Time off", () => {
  const approved = async (days = 2) => {
    const request = await asked({ days });
    const { approval } = await read(request);
    const stepRoles = {
      workforce_manager: [priya, manager],
      hr_manager: [hana, hr],
    } as const;
    for (const { approvers } of approval.steps ?? []) {
      const [who, roles] =
        stepRoles[approvers[0]!.kind as keyof typeof stepRoles];
      await approve(who, request, roles);
    }
    expect(await waitsFor(request)).toBe("approved");
    return request;
  };
  /** Moves its ends by so many days, as `author`. */
  const correct = async (
    author: typeof priya,
    request: Asked,
    by: { first?: number; last?: number },
    roles: ApproverRoles,
    reason?: string,
  ) => {
    const { timeOff } = await read(request);
    const result = await as(author).correctTimeOff(
      {
        ...request,
        firstDay: addDays(timeOff.firstDay, by.first ?? 0),
        lastDay: addDays(timeOff.lastDay!, by.last ?? 0),
        startsAfternoon: false,
        endsMorning: false,
        roles,
        ...(reason !== undefined && { reason }),
      },
      today,
    );
    return result.ok ? result.value.state : result.failure;
  };

  it("adds or moves days for someone who alone passes every step, on their approval", async () => {
    await setApprovalWorkflow(owner, brightside, [managerThenHr[0]!]);
    const request = await approved();
    expect(await correct(hana, request, { last: 1 }, hr)).toBe("needsSteps");
    expect(await correct(wes, request, { last: 1 }, manager)).toBe("approved");
    expect(await correct(wes, request, { first: 1, last: 1 }, manager)).toBe(
      "approved",
    );
    expect((await read(request)).approval.passes).toMatchObject([
      { by: { name: "Wes" } },
    ]);
  });

  it("refuses everyone where it needs two steps, but cuts and cancels for any Approver", async () => {
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    const request = await approved(3);
    expect(await correct(priya, request, { last: 1 }, accountOwner)).toBe(
      "needsSteps",
    );
    expect(
      await correct(johnny, request, { last: 1 }, administrator, "He's away"),
    ).toBe("needsSteps");
    const none = { ...no } satisfies ApproverRoles;
    expect(await correct(wes, request, { last: -1 }, none)).toBe("approved");
    expect(await as(wes).cancelTimeOff(request, today)).toMatchObject({
      ok: true,
    });
  });

  it("asks which steps by the length it would then have", async () => {
    await setApprovalWorkflow(owner, brightside, [
      managerThenHr[0]!,
      { ...managerThenHr[1]!, atLeastDays: 4 },
    ]);
    const request = await asked({ days: 2 });
    await approve(priya, request, manager);
    expect(await correct(priya, request, { last: 1 }, manager)).toBe(
      "approved",
    );
    expect(await correct(priya, request, { last: 1 }, manager)).toBe(
      "needsSteps",
    );
  });

  it("asks an Administrator the step doesn't name why", async () => {
    await setApprovalWorkflow(owner, brightside, [managerThenHr[0]!]);
    const request = await approved();
    expect(await correct(johnny, request, { last: 1 }, administrator)).toBe(
      "reasonNeeded",
    );
    expect(
      await correct(johnny, request, { last: 1 }, administrator, "Agreed"),
    ).toBe("approved");
    expect(announced().at(-1)).not.toHaveProperty("approval");
    const [words] = await history(request);
    expect(words).toEqual([
      expect.stringMatching(
        /^Changed to .* by Johnny in place of a Workforce manager/,
      ),
      "Agreed",
    ]);
  });

  it("reads old Approved Leave without a copy as the default, whatever the Account has now", async () => {
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    const request = await approved();
    await owner
      .updateTable("timeOff")
      .set({ approvalSteps: null, stepPasses: "[]" })
      .where("id", "=", request.id)
      .execute();
    expect(await correct(hana, request, { last: 1 }, hr)).toBe("approved");
    expect(await correct(johnny, request, { last: 1 }, administrator)).toBe(
      "reasonNeeded",
    );
  });

  it("adds days to a request for any Approver, which starts it again unapproved", async () => {
    await setApprovalWorkflow(owner, brightside, managerThenHr);
    const request = await asked();
    await approve(priya, request, manager);
    expect(await correct(priya, request, { last: 1 }, manager)).toBe(
      "requested",
    );
    expect(await waitsFor(request)).toEqual(["workforce_manager"]);
  });
});
