// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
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
async function asked({
  worker = kenji,
  typeId = types.annual,
  days = 1,
  half = false,
} = {}): Promise<{ id: string; workerId: string }> {
  weeks += 1;
  const monday = addDays(today, 7 * weeks);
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

  it("announces each once, saying nothing of the steps", async () => {
    const request = await asked();
    await approve(priya, request, manager);
    await approve(johnny, request, administrator, "Hana is away");

    const [, passed, overrode] = publisher.published.map(
      ({ detail }) => detail as unknown as Record<string, unknown>,
    );
    expect(publisher.published).toHaveLength(3);
    expect(passed).toMatchObject({
      by: priya,
      timeOff: { state: "requested", version: 2 },
      before: {},
    });
    expect(overrode).toMatchObject({ before: { state: "requested" } });
    expect(overrode).toHaveProperty("reason", "Hana is away");
    for (const detail of [passed, overrode]) {
      expect(detail).not.toHaveProperty("approval");
      expect(JSON.stringify(detail)).not.toMatch(/hr_manager|waitsFor|steps/i);
    }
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
