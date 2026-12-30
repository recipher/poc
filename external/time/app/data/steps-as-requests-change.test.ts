// @vitest-environment node
/** What becomes of a request's Approval steps as it changes (ADR 0126). */
import { testDb } from "@poc/db/testing";
import type {
  AccountRecord,
  TimeEvent,
  TimeOffDetail,
  WorkerRecord,
} from "@poc/events";
import { drainOutbox, memoryPublisher } from "@poc/events/server";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { asWorkforceManager, decideAsShown } from "../../db/decide-as-shown.ts";
import type { DB } from "../../db/types.ts";
import {
  type ApprovalStep,
  type ApproverRoles,
  currentStepOf,
} from "../lib/approval-steps.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { historyLines } from "../lib/time-off-history.ts";
import { setApprovalWorkflow } from "../test/approval-workflow.ts";
import { setUpDay } from "../test/set-up-day.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const person = (name: string) => ({
  id: `auth0|${name.toLowerCase()}`,
  name,
  email: `${name.toLowerCase()}@example.com`,
});
const priya = person("Priya");
const hana = person("Hana");
const wes = person("Wes");

const no = { own: false, kinds: [], overrides: false } as const;
const manager: ApproverRoles = { ...no, kinds: ["workforce_manager"] };
const hr: ApproverRoles = { ...no, kinds: ["hr_manager"] };

const byManager: ApprovalStep = { approvers: [{ kind: "workforce_manager" }] };
const byHr: ApprovalStep = { approvers: [{ kind: "hr_manager" }] };
const byOwner: ApprovalStep = { approvers: [{ kind: "account_owner" }] };
/** The HR manager's check of Leave of at least 4 days. */
const longByHr: ApprovalStep = { ...byHr, atLeastDays: 4 };

const today = "2026-06-15";
/** Monday to Friday, with no Holidays until a test has one. */
const week = { firstDay: "2026-07-06", lastDay: "2026-07-10" };

let publisher = memoryPublisher<TimeEvent>();
const as = (author: typeof priya) => createTimeOffData(db, author, publisher);
beforeEach(async () => {
  await drainOutbox(db, memoryPublisher<TimeEvent>());
  publisher = memoryPublisher<TimeEvent>();
});

const policies = createPoliciesData(db, priya, memoryPublisher());
const settings: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
};
let base: string;
async function offered(name: string) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  await policies.setPolicyType(base, added.value.id, settings, setUpDay);
  return added.value.id;
}
let annual: string;
beforeAll(async () => {
  base = (await policies.defaultPolicy()).id;
  annual = await offered("Annual leave");
});

let ids = 0;
const idOf = (tag: string) =>
  `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

const audit = { updatedAt: "2026-12-05T10:00:00.000Z", updatedBy: priya };
const hear = (source: string, detailType: string, detail: object) =>
  receive(
    db,
    {
      source,
      detailType,
      detail: { id: idOf("E"), by: priya, ...detail },
    } as Parameters<typeof receive>[1],
    today,
  );

async function hearAccount(account: AccountRecord) {
  await hear("poc.account", "Account changed", { account });
  return account;
}
/** An Account with these steps of its own, or none. */
async function accountOf(name: string, steps: ApprovalStep[] | null) {
  const account = await hearAccount({
    id: idOf("A"),
    name,
    ownerEmail: `owner${ids}@example.com`,
    country: "AD",
    region: null,
    plan: "Team",
    status: "Active",
    customerSince: "2021-03-14",
    seats: 3,
    members: [],
    closures: [],
    workedHolidays: [],
    archived: false,
    version: 1,
    ...audit,
  });
  if (steps) await setApprovalWorkflow(owner, account.id, steps);
  return account;
}

const hearWorker = (worker: WorkerRecord) =>
  hear("poc.worker", "Worker changed", { worker });
/** Ana, a Worker of the Account, in a Country of their own if `country`. */
async function ana(accountId: string | null, country = "AD") {
  const worker: WorkerRecord = {
    id: idOf("W"),
    name: "Ana",
    role: "Engineer",
    location: "Somewhere",
    status: "Active",
    email: `ana${ids}@example.com`,
    country,
    region: null,
    startDate: "2020-01-06",
    accountId,
    payGroupId: null,
    archived: false,
    version: 1,
    ...audit,
  };
  await hearWorker(worker);
  return worker;
}
const move = (worker: WorkerRecord, to: Partial<WorkerRecord>) =>
  hearWorker({ ...worker, version: worker.version + 1, ...to });

/** The Country's Holidays of 2026 become those on `dates`. */
let snapshots = 0;
const holidaysOf = (country: string, dates: string[]) =>
  hear("poc.holidays", "Holidays changed", {
    country,
    year: 2026,
    version: (snapshots += 1),
    holidays: dates.map((date) => ({ name: "A Holiday", date, regions: [] })),
  });

const whole = { startsAfternoon: false, endsMorning: false };
async function asked(workerId: string, dates = week, typeId = annual) {
  const input = { workerId, typeId, ...dates, ...whole };
  const added = await as(wes).addTimeOff(input, today);
  if (!added.ok) throw new Error(JSON.stringify(added));
  return { id: added.value.id, workerId };
}
type Asked = Awaited<ReturnType<typeof asked>>;

async function approve(
  author: typeof priya,
  request: Asked,
  roles: ApproverRoles,
) {
  const decided = await decideAsShown(
    as(author),
    { ...request, decision: "approved", roles },
    today,
  );
  if (!decided.ok) throw new Error(JSON.stringify(decided));
}
async function change(request: Asked, dates: object) {
  const changed = await as(wes).changeOwnTimeOff(
    { ...request, ...week, ...whole, ...dates },
    today,
  );
  if (!changed.ok) throw new Error(JSON.stringify(changed));
  return changed.value;
}

const read = async ({ id, workerId }: Asked) =>
  (await as(wes).ownTimeOff(workerId, id, today))!;
/** Whom it waits for, or its state once it waits for nobody. */
async function waitsFor(request: Asked) {
  const { timeOff, approval } = await read(request);
  return timeOff.state === "requested"
    ? currentStepOf(approval)?.approvers.join()
    : timeOff.state;
}
/** What its History says, newest first, without the dates it was said on. */
const history = async (request: Asked) =>
  historyLines((await read(request)).history).map(({ words }) =>
    words.replace(/, \d+ \w+ \d{4}/, ""),
  );
/** The one Event since `from`, with all it says of the request's approval. */
async function announcedOnce(from: number) {
  await drainOutbox(db, publisher);
  expect(publisher.published).toHaveLength(from + 1);
  const { by, timeOff, before, workerName, approval } = publisher.published[
    from
  ]!.detail as TimeOffDetail;
  expect(workerName).toBe("Ana");
  expect(before).not.toHaveProperty("steps");
  return { by: by.name, state: timeOff.state, before, approval };
}
/** When it reached the step it's at. */
const since = async ({ id }: Asked) =>
  (
    await db
      .selectFrom("timeOff")
      .select("atStepSince")
      .where("id", "=", id)
      .executeTakeFirstOrThrow()
  ).atStepSince!.getTime();
/** Puts back when it reached its step, so a later one shows. */
async function longAgo({ id }: Asked) {
  const atStepSince = new Date("2026-06-01T09:00:00.000Z");
  await owner
    .updateTable("timeOff")
    .set({ atStepSince })
    .where("id", "=", id)
    .execute();
  return atStepSince.getTime();
}

describe("a request whose dates change", () => {
  it("starts again on the Account's steps now once it adds a day, and those who approved may again", async () => {
    const account = await accountOf("Acme", [byManager, byHr]);
    const request = await asked((await ana(account.id)).id, {
      ...week,
      lastDay: "2026-07-08",
    });
    await approve(priya, request, manager);
    const before = await longAgo(request);
    await setApprovalWorkflow(owner, account.id, [byManager, byOwner]);

    expect((await change(request, {})).state).toBe("requested");

    expect(await waitsFor(request)).toBe("workforce_manager");
    expect(await since(request)).toBeGreaterThan(before);
    expect((await history(request))[0]).toBe(
      "Changed to 6 Jul 2026 – 10 Jul 2026 by Wes. Its approvals started again.",
    );
    expect(await announcedOnce(2)).toEqual({
      by: "Wes",
      state: "requested",
      before: { lastDay: "2026-07-08", days: 3 },
      approval: {
        waitsFor: ["workforce_manager"],
        passedBy: [],
        reason: "started_again",
      },
    });
    await approve(priya, request, manager);
    expect(await waitsFor(request)).toBe("account_owner");
  });

  it("starts again when moved to fewer days", async () => {
    const account = await accountOf("Acme", [byManager, byHr]);
    const request = await asked((await ana(account.id)).id);
    await approve(priya, request, manager);
    await change(request, { firstDay: "2026-07-13", lastDay: "2026-07-13" });
    expect(await waitsFor(request)).toBe("workforce_manager");
  });

  it("keeps its approvals and its time at the step through a cut that changes no step", async () => {
    const account = await accountOf("Acme", [byManager, byHr]);
    const request = await asked((await ana(account.id)).id);
    await approve(priya, request, manager);
    const before = await longAgo(request);
    await setApprovalWorkflow(owner, account.id, [byOwner]);

    await change(request, { lastDay: "2026-07-07" });

    expect(await waitsFor(request)).toBe("hr_manager");
    expect(await since(request)).toBe(before);
    expect((await history(request))[0]).toBe(
      "Changed to 6 Jul 2026 – 7 Jul 2026 by Wes",
    );
    // It says where it is, but that this didn't bring it there.
    expect(await announcedOnce(2)).toEqual({
      by: "Wes",
      state: "requested",
      before: { lastDay: "2026-07-10", days: 5 },
      approval: { waitsFor: ["hr_manager"], passedBy: [priya] },
    });
  });

  it("goes on to the next step when an Approver's cut drops the one it's at", async () => {
    const account = await accountOf("Acme", [byManager, longByHr, byOwner]);
    const request = await asked((await ana(account.id)).id);
    await approve(priya, request, manager);
    const before = await longAgo(request);
    const cut = { ...week, ...whole, lastDay: "2026-07-08" };
    await as(hana).correctTimeOff(
      { roles: asWorkforceManager, ...request, ...cut },
      today,
    );

    expect(await waitsFor(request)).toBe("account_owner");
    expect(await since(request)).toBeGreaterThan(before);
    expect((await history(request))[0]).toBe(
      "Changed to 6 Jul 2026 – 8 Jul 2026 by Hana. It no longer needed an HR manager. It then waited for the Account Owner.",
    );
    expect(await announcedOnce(2)).toEqual({
      by: "Hana",
      state: "requested",
      before: { lastDay: "2026-07-10", days: 5 },
      approval: {
        waitsFor: ["account_owner"],
        passedBy: [priya],
        reason: "length_changed",
      },
    });
  });

  it("is Approved by a cut that leaves no step, in one Change and one Event that says nothing of the steps", async () => {
    const account = await accountOf("Acme", [byManager, longByHr]);
    const request = await asked((await ana(account.id)).id);
    await approve(priya, request, manager);
    publisher = memoryPublisher<TimeEvent>();

    const cut = await change(request, { lastDay: "2026-07-08" });

    expect(cut.state).toBe("approved");
    expect(await waitsFor(request)).toBe("approved");
    expect(await history(request)).toHaveLength(3);
    expect((await history(request))[0]).toBe(
      "Changed to 6 Jul 2026 – 8 Jul 2026 by Wes. It no longer needed an HR manager. It was then Approved.",
    );
    expect(await announcedOnce(0)).toEqual({
      by: "Wes",
      state: "approved",
      before: { state: "requested", days: 5, lastDay: "2026-07-10" },
      approval: undefined,
    });
  });
});

describe("a request a Recount changes", () => {
  it("is Approved with nobody deciding when a Holiday leaves it no step, and stays so when it's put back", async () => {
    const account = await accountOf("Acme", [byManager, longByHr]);
    const request = await asked((await ana(account.id, "BA")).id);
    await approve(priya, request, manager);

    await holidaysOf("BA", ["2026-07-07", "2026-07-08"]);
    expect(await announcedOnce(2)).toMatchObject({
      by: "System",
      state: "approved",
      before: { state: "requested", days: 5 },
      approval: undefined,
    });
    expect(await waitsFor(request)).toBe("approved");
    await holidaysOf("BA", []);
    expect(await waitsFor(request)).toBe("approved");

    expect((await history(request)).slice(0, 2)).toEqual([
      "Recounted to 5 days by System",
      "Recounted to 3 days by System. It no longer needed an HR manager. It was then Approved.",
    ]);
  });

  it("goes back to a step that applies again, its later approval standing", async () => {
    const account = await accountOf("Acme", [longByHr, byManager, byOwner]);
    await holidaysOf("BB", ["2026-07-07", "2026-07-08"]);
    const request = await asked((await ana(account.id, "BB")).id);
    await approve(priya, request, manager);
    const before = await longAgo(request);

    await holidaysOf("BB", []);

    expect(await waitsFor(request)).toBe("hr_manager");
    expect(await since(request)).toBeGreaterThan(before);
    expect((await history(request))[0]).toBe(
      "Recounted to 5 days by System. It then waited for an HR manager.",
    );
    expect(await announcedOnce(2)).toMatchObject({
      by: "System",
      state: "requested",
      approval: {
        waitsFor: ["hr_manager"],
        passedBy: [priya],
        reason: "length_changed",
      },
    });
    await approve(hana, request, hr);
    expect(await waitsFor(request)).toBe("account_owner");
  });

  it("drops a step when a Working pattern shortens it", async () => {
    const account = await accountOf("Acme", [byManager, longByHr]);
    const worker = await ana(account.id);
    const request = await asked(worker.id);
    await approve(priya, request, manager);

    const added = await createWorkingPatternsData(
      db,
      priya,
      publisher,
    ).addPattern(
      {
        workerId: worker.id,
        from: "2026-07-01",
        weeks: 1,
        minutes: [480, 480, 480, 0, 0, 0, 0],
      },
      today,
    );
    expect(added.ok).toBe(true);
    expect(await waitsFor(request)).toBe("approved");
    expect((await history(request))[0]).toBe(
      "Recounted to 3 days by System. It no longer needed an HR manager. It was then Approved.",
    );
  });

  it("brings a step back when its Type's Unit counts more", async () => {
    const typeId = await offered("Study leave");
    const account = await accountOf("Acme", [
      { ...byHr, atLeastDays: 6 },
      byManager,
      byOwner,
    ]);
    const span = { firstDay: "2026-07-06", lastDay: "2026-07-12" };
    const request = await asked((await ana(account.id)).id, span, typeId);
    await approve(priya, request, manager);

    const set = await createPoliciesData(db, priya, publisher).setPolicyType(
      base,
      typeId,
      {
        ...settings,
        counting: {
          per: "leaveYear",
          unit: "calendarDays",
          allowance: 25,
          carryOver: noCarryOver,
        },
      },
      today,
    );
    expect(set.ok).toBe(true);
    expect(await waitsFor(request)).toBe("hr_manager");
    expect((await history(request))[0]).toBe(
      "Recounted to 7 days by System. It then waited for an HR manager.",
    );
    expect(await announcedOnce(2)).toMatchObject({
      by: "System",
      approval: { waitsFor: ["hr_manager"], reason: "length_changed" },
    });
  });
});

describe("a request whose Worker moves", () => {
  it("starts again on the new Account's steps, though its days stay the same", async () => {
    const [acme, zenith] = [
      await accountOf("Acme", [byManager, byHr]),
      await accountOf("Zenith", [byManager, byOwner]),
    ];
    const worker = await ana(acme.id);
    const passed = await asked(worker.id);
    await approve(priya, passed, manager);
    const untouched = await asked(worker.id, {
      firstDay: "2026-08-03",
      lastDay: "2026-08-03",
    });
    // A day gone, as one asked for before its Worker moved may be.
    const gone = await asked(worker.id, {
      firstDay: "2026-06-15",
      lastDay: "2026-06-15",
    });
    const approved = await asked(worker.id, {
      firstDay: "2026-09-07",
      lastDay: "2026-09-07",
    });
    await approve(priya, approved, manager);
    await approve(hana, approved, hr);
    const before = await longAgo(passed);
    publisher = memoryPublisher<TimeEvent>();

    await move(worker, { accountId: zenith.id });

    const line =
      "Its approvals started again, as Ana moved to Zenith, by System";
    for (const request of [passed, untouched, gone]) {
      expect(await waitsFor(request)).toBe("workforce_manager");
      expect((await history(request))[0]).toBe(line);
    }
    expect(await since(passed)).toBeGreaterThan(before);
    expect(await waitsFor(approved)).toBe("approved");
    expect(await history(approved)).toHaveLength(3);
    await drainOutbox(db, publisher);
    expect(publisher.published).toHaveLength(3);
    expect(JSON.stringify(publisher.published)).not.toMatch(/steps|Zenith/i);

    for (const { detail } of publisher.published) {
      expect(detail).toMatchObject({
        by: { id: "system" },
        before: {},
        reason: "Account changed",
        workerName: "Ana",
        approval: {
          waitsFor: ["workforce_manager"],
          passedBy: [],
          reason: "started_again",
        },
      });
    }

    await approve(priya, passed, manager);
    expect(await waitsFor(passed)).toBe("account_owner");
  });

  it("does so in the one Change that Recounts it, even where its Country is what's said to have changed", async () => {
    const [acme, zenith] = [
      await accountOf("Acme", [byManager, byHr]),
      await accountOf("Zenith", [byOwner]),
    ];
    await holidaysOf("BG", ["2026-07-07"]);
    const worker = await ana(acme.id);
    const request = await asked(worker.id);

    await move(worker, { accountId: zenith.id, country: "BG" });

    expect(await waitsFor(request)).toBe("account_owner");
    expect(await history(request)).toEqual([
      "Recounted to 4 days by System. Its approvals started again, as Ana moved to Zenith.",
      "Requested by Wes",
    ]);
    expect(await announcedOnce(1)).toMatchObject({
      by: "System",
      before: { days: 5 },
      approval: {
        waitsFor: ["account_owner"],
        passedBy: [],
        reason: "started_again",
      },
    });
  });

  it("starts again on the default's when they become Unallocated", async () => {
    const acme = await accountOf("Acme", [byHr]);
    const worker = await ana(acme.id);
    const request = await asked(worker.id);
    await move(worker, { accountId: null });
    expect(await waitsFor(request)).toBe(
      "workforce_manager,hr_manager,account_owner,hr_team",
    );
    expect((await history(request))[0]).toBe(
      "Its approvals started again, as Ana became Unallocated, by System",
    );
  });

  it("is only Cancelled where they're Archived too", async () => {
    const [acme, zenith] = [
      await accountOf("Acme", [byHr]),
      await accountOf("Zenith", null),
    ];
    const worker = await ana(acme.id);
    const request = await asked(worker.id);
    await move(worker, { accountId: zenith.id, archived: true });
    expect(await history(request)).toEqual([
      "Cancelled by System",
      "Requested by Wes",
    ]);
    expect(await announcedOnce(1)).toMatchObject({
      state: "cancelled",
      approval: undefined,
    });
  });

  it("is left alone when only their Region changes, or their Account is Archived, restored or given another workflow", async () => {
    const acme = await accountOf("Acme", [byManager, byHr]);
    const worker = await ana(acme.id);
    const request = await asked(worker.id);
    await approve(priya, request, manager);

    await setApprovalWorkflow(owner, acme.id, [byOwner]);
    await hearAccount({ ...acme, archived: true, version: 2 });
    await hearAccount({ ...acme, version: 3 });
    await move(worker, { region: "AD-07" });

    expect(await waitsFor(request)).toBe("hr_manager");
    expect(await history(request)).toHaveLength(2);
  });
});

describe("asked first what a change of dates would do", () => {
  const dryRun = { dryRun: true };
  const at = (request: Asked, dates: object) => ({
    ...request,
    ...week,
    ...whole,
    ...dates,
  });
  const published = async () => {
    await drainOutbox(db, publisher);
    return publisher.published.length;
  };

  it("says whose approval stops counting and the steps then, and writes nothing", async () => {
    const account = await accountOf("Foresight", [byManager, longByHr]);
    const request = await asked((await ana(account.id)).id);
    await approve(priya, request, manager);
    // The Account's steps now, which only starting again takes up.
    await setApprovalWorkflow(owner, account.id, [byOwner]);
    const [before, events] = [await read(request), await published()];
    const longer = at(request, { lastDay: "2026-07-13" });

    const would = await as(wes).changeOwnTimeOff(longer, today, dryRun);
    expect(would).toMatchObject({
      ok: true,
      value: {
        days: 6,
        state: "requested",
        steps: {
          outcome: "startsAgain",
          noLongerCount: ["Priya"],
          steps: [{ approvers: ["account_owner"], standing: "toCome" }],
        },
      },
    });
    expect(await read(request)).toEqual(before);
    expect(await published()).toBe(events);

    // Saving does what it said, whoever changes it.
    expect(
      await as(priya).correctTimeOff(
        { ...longer, roles: manager },
        today,
        dryRun,
      ),
    ).toEqual(would);
    expect(await as(wes).changeOwnTimeOff(longer, today)).toEqual(would);
    expect(await waitsFor(request)).toBe("account_owner");
  });

  it("says a cut leaves no step, so saving it makes it Approved", async () => {
    const account = await accountOf("Cutting", [byManager, longByHr]);
    const request = await asked((await ana(account.id)).id);
    await approve(priya, request, manager);
    const [before, events] = [await read(request), await published()];
    const shorter = at(request, { lastDay: "2026-07-08" });

    const would = await as(wes).changeOwnTimeOff(shorter, today, dryRun);
    expect(would).toMatchObject({
      ok: true,
      value: { days: 3, state: "approved", steps: { outcome: "approved" } },
    });
    expect(await read(request)).toEqual(before);
    expect(await published()).toBe(events);
    expect(await as(wes).changeOwnTimeOff(shorter, today)).toEqual(would);
    expect(await waitsFor(request)).toBe("approved");
  });

  it("refuses what saving would", async () => {
    const account = await accountOf("Refusing", [byManager]);
    const { id: workerId } = await ana(account.id);
    await asked(workerId, { firstDay: "2026-07-13", lastDay: "2026-07-13" });
    const request = await asked(workerId);
    expect(
      await as(wes).changeOwnTimeOff(
        at(request, { lastDay: "2026-07-14" }),
        today,
        dryRun,
      ),
    ).toMatchObject({ ok: false, failure: "overlaps" });
  });
});
