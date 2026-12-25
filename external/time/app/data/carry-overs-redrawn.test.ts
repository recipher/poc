// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { CarryOver } from "../lib/carry-overs.ts";
import { addDays } from "../lib/days.ts";
import {
  type CarryOverRule,
  noCarryOver,
  type PerLeaveYear,
  unlimited,
} from "../lib/policies.ts";
import { type LeaveYear } from "../lib/leave-year-setting.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import { extendCarryOver } from "./carry-over-extensions.server.ts";
import { remindCarryOvers } from "./carry-over-reminders.server.ts";
import {
  carryOverCauses,
  fixCarryOversAgain,
} from "./carry-overs-fixed-again.server.ts";
import { makeCarryOvers, readCarryOvers } from "./carry-overs.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { lockWorker } from "./time-off-core.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";

// Leave years that go by each Worker's Start date, and what correcting it
// does (ADR 0104): the closed ones are redrawn with it, their Carry-overs'
// dates and Adjustments moving, and a cut-down year fits between its
// neighbours (ADR 0106).

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const time = createTimeData(db);

const byStart = (months = 0): LeaveYear => ({ from: "startDate", months });
const january: LeaveYear = { day: 1, month: 1 };

/** Up to `cap` days, for `expiryMonths`. */
const upTo = (cap: number, expiryMonths: number | null): CarryOverRule => ({
  tiers: [{ cap, expiryMonths }],
  deficitCarries: false,
  protectedBy: [],
});

let types = 0;
/** A new Type the Default Policy counts by `counting`, since 2020. */
async function counted(counting: Partial<PerLeaveYear> = {}) {
  types += 1;
  const added = await policies.addType({
    name: `Leave ${types}`,
    family: "leave",
  });
  if (!added.ok) throw new Error("The Type was refused");
  await counts(added.value.id, counting, "2020-01-01");
  return added.value.id;
}

/** Has the Default Policy count `typeId` by `counting`, from `on`. */
async function counts(
  typeId: string,
  counting: Partial<PerLeaveYear>,
  on: string,
) {
  const { id } = await policies.defaultPolicy();
  const set = await policies.setPolicyType(
    id,
    typeId,
    {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "leaveYear",
        allowance: 25,
        carryOver: upTo(5, 3),
        ...counting,
      },
    },
    on,
  );
  if (!set.ok) throw new Error("The settings were refused");
}

/** Starts the Default Policy's Leave year on `leaveYear`. */
async function movesTo(leaveYear: LeaveYear) {
  const { id } = await policies.defaultPolicy();
  const moved = await policies.setLeaveYear(id, leaveYear);
  if (!moved.ok) throw new Error("The Leave year was refused");
}

let events = 0;
/** Worker announces `worker` as it is now. */
function announced(worker: WorkerRecord, on: string) {
  events += 1;
  return receive(
    db,
    {
      source: "poc.worker",
      detailType: worker.version === 1 ? "Worker added" : "Worker changed",
      detail: {
        id: `01KH000000000000000RD${String(events).padStart(5, "0")}`,
        by: alice,
        worker,
      },
    },
    on,
  );
}

let workers = 0;
/** A new Worker in Great Britain, started on `startDate`. */
async function starts(startDate: string): Promise<WorkerRecord> {
  workers += 1;
  const number = String(workers).padStart(3, "0");
  const worker: WorkerRecord = {
    id: `01KH00000000000000000RD${number}`,
    name: `Ada ${number}`,
    role: "Engineer",
    location: "London",
    status: "Active",
    email: `ada-${number}@example.com`,
    country: "GB",
    region: null,
    startDate,
    accountId: null,
    payGroupId: null,
    archived: false,
    version: 1,
    updatedAt: "2025-01-01T00:00:00.000Z",
    updatedBy: alice,
  };
  await announced(worker, "2025-01-01");
  return worker;
}

/** Corrects `worker`'s Start date to `startDate` on `on`. */
async function corrected(worker: WorkerRecord, startDate: string, on: string) {
  worker.version += 1;
  worker.startDate = startDate;
  await announced({ ...worker }, on);
}

const timeOffOf = ({ id, name, email }: WorkerRecord) =>
  createTimeOffData(db, { id, name, email }, memoryPublisher());

async function asks(
  worker: WorkerRecord,
  typeId: string,
  firstDay: string,
  lastDay: string,
): Promise<boolean> {
  const added = await timeOffOf(worker).addTimeOff(
    {
      workerId: worker.id,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    "2025-01-02",
  );
  return added.ok;
}

async function adjusts(
  worker: WorkerRecord,
  typeId: string,
  days: number,
  leaveYear: "this" | "next",
  on: string,
) {
  const made = await entitlements.addAdjustment(
    { workerId: worker.id, typeId, days, reason: "Agreed", leaveYear },
    on,
  );
  if (!made.ok) throw new Error(`Refused: ${made.failure}`);
  return made.value;
}

const carryOversOf = async ({ id }: { id: string }, typeId: string) =>
  (await readCarryOvers(db, [id])).filter(
    (carryOver) => carryOver.typeId === typeId,
  );

const yearText = ({ yearFirstDay, yearLastDay }: CarryOver) =>
  `${yearFirstDay} ${yearLastDay}`;

const closedOf = async (worker: { id: string }, typeId: string) =>
  (await carryOversOf(worker, typeId)).map((carryOver) => ({
    year: yearText(carryOver),
    leftOver: carryOver.leftOver,
    days: carryOver.days,
  }));

/** Their Balances of `typeId` in the Leave years `year` names, on `today`. */
async function balancesIn(
  worker: WorkerRecord,
  typeId: string,
  year: number,
  today: string,
) {
  const timeOff = timeOffOf(worker);
  const found = (await timeOff.workerPolicy(worker.id))!;
  const read = await readWorkerYear(
    { time, timeOff, policies },
    found,
    year,
    today,
  );
  return read!.view.balances.filter(
    (balance) => balance.year === year && balance.type.id === typeId,
  );
}

const changesOf = async (id: string) =>
  (await readHistory(db, { record: "carry-over", id })).changes
    .slice()
    .reverse();

beforeEach(async () => {
  await sql`
    truncate carry_overs, policy_type_counting_since,
      worker_type_counting_since, policy_types, outbox cascade
  `.execute(owner);
  await sql`update carry_over_go_live set go_live = '2025-06-01'`.execute(
    owner,
  );
  // Those of the cases before, so that the job closes only this one's.
  await sql`update worker_copies set archived = true`.execute(owner);
  await movesTo(byStart());
});

/** ADR 0104's: 25 days, up to 5 carried, from 15 March 2025, 20 taken. */
async function adrExample() {
  const annual = await counted();
  const ada = await starts("2025-03-15");
  expect(await asks(ada, annual, "2025-06-02", "2025-06-27")).toBe(true);
  await makeCarryOvers(db, "2026-03-16");
  expect(await closedOf(ada, annual)).toEqual([
    { year: "2025-03-15 2026-03-14", leftOver: 5, days: 5 },
  ]);
  return { annual, ada };
}
const june = "2026-06-01";

describe("A Policy that starts the Leave year on the Start date", () => {
  it("keeps the Default Policy's day and month beside it for the server a deploy behind", async () => {
    await movesTo({ day: 6, month: 4 });
    await movesTo(byStart(6));
    const stored = await owner
      .selectFrom("policies")
      .select(["leaveYearDay", "leaveYearMonth", "leaveYearMonthsAfterStart"])
      .where("country", "is", null)
      .execute();
    expect(stored).toEqual([
      { leaveYearDay: 6, leaveYearMonth: 4, leaveYearMonthsAfterStart: 6 },
    ]);
    expect((await policies.defaultPolicy()).leaveYear).toEqual(byStart(6));
    await movesTo(january);
    expect((await policies.defaultPolicy()).leaveYear).toEqual(january);
  });

  it("gives way to an Account's or Country's own, and can be set for one", async () => {
    const added = await policies.addPolicy("JP", null);
    if (!added.ok) throw new Error("The Policy was refused");
    const { id } = added.value;
    const leaveYearIn = async (id: string) =>
      (await policies.policiesInUse()).find((policy) => policy.id === id)!
        .leaveYear;
    await policies.setLeaveYear(id, byStart(6));
    expect(await leaveYearIn(id)).toEqual(byStart(6));
    expect(await policies.removePolicy(id)).toMatchObject({
      failure: "notEmpty",
    });
    await policies.setLeaveYear(id, null);
    expect(await leaveYearIn(id)).toBeNull();
    expect((await policies.removePolicy(id)).ok).toBe(true);
  });

  it("cuts the first Leave year down to the part employed, and gives Japan nothing in it", async () => {
    await movesTo(byStart(6));
    const paid = await counted({
      allowance: 10,
      waitingPeriod: { length: 6, unit: "months", variant: "nothingUntilEnd" },
    });
    const plain = await counted({ allowance: 10 });
    const kenji = await starts("2026-04-01");
    const [part] = await balancesIn(kenji, paid, 2025, "2026-05-01");
    expect(part).toMatchObject({
      bounds: { start: "2025-10-01", end: "2026-09-30" },
      entitlement: { days: 0 },
    });
    // 183 of 365 days: 5.01, rounded up to 5.5.
    const [cut] = await balancesIn(kenji, plain, 2025, "2026-05-01");
    expect(cut!.entitlement.days).toBe(5.5);
    const [first] = await balancesIn(kenji, paid, 2026, "2026-10-01");
    expect(first).toMatchObject({
      bounds: { start: "2026-10-01", end: "2027-09-30" },
      entitlement: { days: 10 },
    });
  });

  it("stores the months after the Start date a closed Leave year started on", async () => {
    await movesTo(byStart(6));
    const annual = await counted();
    const kenji = await starts("2025-04-01");
    await makeCarryOvers(db, "2026-01-05");
    expect(await carryOversOf(kenji, annual)).toMatchObject([
      { yearFirstDay: "2024-10-01", monthsAfterStart: 6 },
    ]);
  });
});

describe("A Start date corrected by a few days", () => {
  it("moves the closed Leave year with it, with one Carry-over on its new anchor, and its Change", async () => {
    const { annual, ada } = await adrExample();
    const { id } = (await carryOversOf(ada, annual))[0]!;
    // 1 to 14 March, in the closed year until it moves.
    await asks(ada, annual, "2026-03-02", "2026-03-03");
    expect(await closedOf(ada, annual)).toMatchObject([
      { leftOver: 3, days: 3 },
    ]);

    await corrected(ada, "2025-03-01", june);

    expect(await carryOversOf(ada, annual)).toMatchObject([
      {
        id,
        yearFirstDay: "2025-03-01",
        yearLastDay: "2026-02-28",
        anchor: "2026-03-01",
        leftOver: 5,
        days: 5,
      },
    ]);
    // Counted in the open year alone: its 25 and the 5, less those 2, and
    // the 3 of the 5 not taken by 31 May.
    const [open] = await balancesIn(ada, annual, 2026, june);
    expect(open).toMatchObject({
      bounds: { start: "2026-03-01", end: "2027-02-28" },
      awaiting: 2,
      entitlement: {
        lapse: 3,
        uses: [{ expiryDate: "2026-05-31", used: 2, unused: 3 }],
      },
      left: 25,
    });
    const last = (await changesOf(id)).at(-1)!;
    expect(last).toMatchObject({
      kind: "edited",
      by: SYSTEM,
      reason: "Start date changed",
      before: {
        yearFirstDay: "2025-03-15",
        yearLastDay: "2026-03-14",
        anchor: "2026-03-15",
        leftOver: 3,
        days: 3,
      },
      after: {
        yearFirstDay: "2025-03-01",
        yearLastDay: "2026-02-28",
        anchor: "2026-03-01",
        leftOver: 5,
        days: 5,
      },
    });
    expect(await makeCarryOvers(db, "2026-06-02")).toBe(0);
  });

  it("gives its History the Leave year's dates before and after each correction, whatever else the Change holds", async () => {
    const { annual, ada } = await adrExample();
    const { id } = (await carryOversOf(ada, annual))[0]!;
    await corrected(ada, "2025-03-01", june);
    await corrected(ada, "2025-03-10", june);

    const [history] = await entitlements.carryOverHistories([id]);
    expect(
      history!.fixings.map(({ cause, leaveYear }) => [cause, leaveYear]),
    ).toEqual([
      [
        "Start date changed",
        {
          before: { start: "2025-03-01", end: "2026-02-28" },
          after: { start: "2025-03-10", end: "2026-03-09" },
        },
      ],
      [
        "Start date changed",
        {
          before: { start: "2025-03-15", end: "2026-03-14" },
          after: { start: "2025-03-01", end: "2026-02-28" },
        },
      ],
    ]);
  });

  it("moves it the other way too, however many are closed, each from the one before", async () => {
    const { annual, ada } = await adrExample();
    await asks(ada, annual, "2026-04-01", "2026-04-02");
    await makeCarryOvers(db, "2028-04-01");
    const before = await carryOversOf(ada, annual);
    expect(before).toHaveLength(3);

    await corrected(ada, "2025-03-20", "2028-05-01");
    const moved = await carryOversOf(ada, annual);
    expect(moved.map(yearText)).toEqual([
      "2025-03-20 2026-03-19",
      "2026-03-20 2027-03-19",
      "2027-03-20 2028-03-19",
    ]);
    expect(moved.map(({ id }) => id)).toEqual(before.map(({ id }) => id));

    // And back, to what they were.
    await corrected(ada, "2025-03-15", "2028-05-02");
    expect(await carryOversOf(ada, annual)).toEqual(before);
  });

  it("neither cancels nor refuses Time off, nor announces anything", async () => {
    const { annual, ada } = await adrExample();
    await asks(ada, annual, "2026-07-01", "2026-07-31");
    const read = () =>
      owner
        .selectFrom("timeOff")
        .selectAll()
        .where("workerId", "=", ada.id)
        .orderBy("id")
        .execute();
    const before = await read();
    await owner.deleteFrom("outbox").execute();
    await corrected(ada, "2025-03-01", june);
    expect(await read()).toEqual(before);
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });
});

describe("A Start date corrected by exactly a year", () => {
  it("leaves the dates alone, and changes only what they were employed for", async () => {
    const annual = await counted();
    const ada = await starts("2024-03-15");
    await makeCarryOvers(db, "2026-03-16");
    await makeCarryOvers(db, "2027-03-16");
    const before = await carryOversOf(ada, annual);
    expect(before).toHaveLength(2);

    await corrected(ada, "2026-03-15", "2027-04-01");
    expect(await closedOf(ada, annual)).toEqual([
      { year: "2025-03-15 2026-03-14", leftOver: 0, days: 0 },
      { year: "2026-03-15 2027-03-14", leftOver: 25, days: 5 },
    ]);
    expect(await makeCarryOvers(db, "2027-04-02")).toBe(0);
  });
});

describe("An Adjustment, when the Start date is corrected", () => {
  it("moves with the Leave year it was made for, unchanged otherwise, and stays on a day of its own", async () => {
    const annual = await counted();
    const ada = await starts("2025-03-15");
    const closed = await adjusts(ada, annual, 1, "this", "2025-08-01");
    const open = await adjusts(ada, annual, 2, "next", "2025-08-01");
    const next = await adjusts(ada, annual, 3, "next", "2026-04-01");
    const own = await adjusts(ada, annual, 4, "this", "2025-08-01");
    await sql`
      update adjustments set leave_year_start = '2026-03-05' where id = ${own.id}
    `.execute(owner);
    await makeCarryOvers(db, "2026-03-16");
    const before = await entitlements.adjustmentsOf([ada.id]);

    await corrected(ada, "2025-03-01", june);

    const days = {
      [closed.id]: "2025-03-01",
      [open.id]: "2026-03-01",
      [next.id]: "2027-03-01",
      [own.id]: "2026-03-05",
    };
    expect(await entitlements.adjustmentsOf([ada.id])).toEqual(
      before.map((each) => ({ ...each, leaveYearStart: days[each.id] })),
    );
    // The closed year has its own 1, and the 4 are in the open one.
    expect(await closedOf(ada, annual)).toMatchObject([{ leftOver: 26 }]);
  });

  it("moves where no Leave year has closed", async () => {
    const annual = await counted();
    const ada = await starts("2026-03-15");
    await adjusts(ada, annual, 1, "this", "2026-04-01");
    await corrected(ada, "2026-03-20", "2026-04-02");
    expect(await entitlements.adjustmentsOf([ada.id])).toMatchObject([
      { leaveYearStart: "2026-03-20" },
    ]);
  });
});

/** Extends the first Tier's days of `carryOver` by 10 days. */
const extendsIt = ({ id, typeId }: CarryOver, worker: { id: string }) =>
  extendCarryOver(db, alice, {
    workerId: worker.id,
    typeId,
    carryOverId: id,
    part: { tier: 1, partId: null },
    extensionDays: 10,
    reason: "Was away",
  });

describe("A closed Leave year that hasn't ended once redrawn", () => {
  it("is open again: its Carry-over goes, with all it holds, and the job makes a new one when it ends, by the Policy of that day", async () => {
    const sick = await counted({ carryOver: noCarryOver });
    const annual = await counted({
      steps: { countFrom: "reachedIn", list: [{ months: 1, allowance: 26 }] },
      carryOver: {
        ...upTo(5, 3),
        protectedBy: [{ typeId: sick, expiryMonths: 18 }],
      },
    });
    const ada = await starts("2025-03-15");
    await asks(ada, sick, "2025-06-02", "2025-06-06");
    await adjusts(ada, annual, 1, "this", "2025-08-01");
    await makeCarryOvers(db, "2026-03-16");
    const its = (await carryOversOf(ada, annual))[0]!;
    expect(its.parts).toMatchObject([{ days: 5 }]);
    expect((await extendsIt(its, ada)).ok).toBe(true);

    await corrected(ada, "2025-04-01", "2026-03-20");

    expect(await readCarryOvers(db, [ada.id])).toEqual([]);
    const removed = (await changesOf(its.id)).at(-1)!;
    expect(removed).toMatchObject({
      kind: "removed",
      by: SYSTEM,
      reason: "Start date changed",
      before: { yearLastDay: "2026-03-14", leftOver: 27, days: 5 },
      after: { yearLastDay: null, leftOver: null, days: null },
    });
    for (const table of [
      "carryOverTierParts",
      "carryOverProtectedDays",
      "carryOverExtensions",
      "carryOverSteps",
    ] as const) {
      expect(
        await owner
          .selectFrom(table)
          .select("carryOverId")
          .where("carryOverId", "=", its.id)
          .execute(),
      ).toEqual([]);
    }
    expect(
      (await balancesIn(ada, annual, 2025, "2026-03-20"))[0],
    ).toMatchObject({
      bounds: { start: "2025-04-01", end: "2026-03-31" },
      entitlement: { days: 27, adjustments: [{ days: 1 }] },
    });

    await counts(annual, { allowance: 30, carryOver: upTo(8, 3) }, june);
    await makeCarryOvers(db, "2026-04-02");
    expect(await closedOf(ada, annual)).toEqual([
      { year: "2025-04-01 2026-03-31", leftOver: 31, days: 8 },
    ]);
  });

  it("and one still open that has now ended is closed by the job's next run", async () => {
    const annual = await counted();
    const ada = await starts("2025-03-15");
    await corrected(ada, "2025-03-01", "2026-03-10");
    expect(await closedOf(ada, annual)).toEqual([]);
    await makeCarryOvers(db, "2026-03-11");
    expect(await closedOf(ada, annual)).toEqual([
      { year: "2025-03-01 2026-02-28", leftOver: 25, days: 5 },
    ]);
  });
});

describe("The use-by dates of days carried", () => {
  it("move with the anchor, any extension on top, and are reminded of again where still to come", async () => {
    const annual = await counted();
    const ada = await starts("2025-03-15");
    await makeCarryOvers(db, "2026-03-16");
    const its = (await carryOversOf(ada, annual))[0]!;
    await extendsIt(its, ada);
    // 14 June, and 10 days.
    await remindCarryOvers(db, "2026-06-20");
    const expires = async () =>
      (await balancesIn(ada, annual, 2026, "2026-06-20"))[0]!.entitlement
        .uses![0];
    expect((await expires())!.expiryDate).toBe("2026-06-24");
    expect(await carryOversOf(ada, annual)).toMatchObject([
      { remindedAt: expect.any(String) },
    ]);

    await corrected(ada, "2025-03-18", "2026-06-20");
    expect((await expires())!.expiryDate).toBe("2026-06-27");
    expect((await carryOversOf(ada, annual))[0]!.remindedAt).toBeFalsy();
    await owner.deleteFrom("outbox").execute();
    await remindCarryOvers(db, "2026-06-20");
    expect(
      (await owner.selectFrom("outbox").select("detail").execute()).map(
        ({ detail }) => detail,
      ),
    ).toMatchObject([{ workerId: ada.id, lastDay: "2026-06-27" }]);

    // To one that has passed, it lapses, and nobody hears again.
    await corrected(ada, "2025-03-01", "2026-06-20");
    expect(await expires()).toMatchObject({
      expiryDate: "2026-06-10",
      lapse: 5,
    });
    expect(await carryOversOf(ada, annual)).toMatchObject([
      { remindedAt: expect.any(String) },
    ]);
  });

  it("move with days that have passed into later Carry-overs", async () => {
    const annual = await counted({ carryOver: upTo(5, 30) });
    const ada = await starts("2025-03-15");
    await makeCarryOvers(db, "2026-03-16");
    const its = (await carryOversOf(ada, annual))[0]!;
    await extendsIt(its, ada);
    await makeCarryOvers(db, "2028-03-16");
    const passing = async () =>
      (await carryOversOf(ada, annual)).map(({ parts = [] }) =>
        parts.map(({ carriedFrom, carriedTo, useBy, days }) => ({
          carriedFrom,
          carriedTo,
          useBy,
          days,
        })),
      );
    const before = await passing();
    // 30 months from 15 March 2026, and 10 days: 24 September 2028.
    expect(before).toEqual([
      [],
      [
        {
          carriedFrom: "2025-03-15",
          carriedTo: "2026-03-14",
          useBy: "2028-09-24",
          days: 5,
        },
      ],
      [
        {
          carriedFrom: "2026-03-15",
          carriedTo: "2027-03-14",
          useBy: "2029-09-14",
          days: 5,
        },
        {
          carriedFrom: "2025-03-15",
          carriedTo: "2026-03-14",
          useBy: "2028-09-24",
          days: 5,
        },
      ],
    ]);
    await corrected(ada, "2025-03-01", "2028-04-01");
    expect(await passing()).toEqual([
      [],
      [
        {
          carriedFrom: "2025-03-01",
          carriedTo: "2026-02-28",
          useBy: "2028-09-10",
          days: 5,
        },
      ],
      [
        {
          carriedFrom: "2026-03-01",
          carriedTo: "2027-02-28",
          useBy: "2029-08-31",
          days: 5,
        },
        {
          carriedFrom: "2025-03-01",
          carriedTo: "2026-02-28",
          useBy: "2028-09-10",
          days: 5,
        },
      ],
    ]);
  });
});

/** A rule of two Tiers, with a protecting Type a cut-down year leaves out. */
const twoTiers = (protector: string): CarryOverRule => ({
  tiers: [
    { cap: 4, expiryMonths: 6 },
    { cap: 3, expiryMonths: 24 },
  ],
  deficitCarries: false,
  protectedBy: [{ typeId: protector, expiryMonths: 9 }],
});

describe("Beside Leave years closed on a fixed day and month", () => {
  /** 2026 closed from 1 January, then by the Start date, 1 March 2025. */
  async function switched() {
    await movesTo(january);
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );
    const sick = await counted({ carryOver: noCarryOver });
    const annual = await counted({ carryOver: twoTiers(sick) });
    const ada = await starts("2025-03-01");
    await asks(ada, sick, "2027-05-03", "2027-05-05");
    await makeCarryOvers(db, "2027-01-05");
    await movesTo(byStart());
    await makeCarryOvers(db, "2028-04-01");
    return { annual, ada };
  }
  const on = "2028-06-01";

  it("cuts down the first by the Start date, and stretches or shrinks it to fit, its share worked out again", async () => {
    const { annual, ada } = await switched();
    const before = await carryOversOf(ada, annual);
    expect(before.map(yearText)).toEqual([
      "2026-01-01 2026-12-31",
      "2027-01-01 2027-02-28",
      "2027-03-01 2028-02-29",
    ]);
    // ADR 0106's 59 of 365 days, 4.5, beside the 7 carried out of 2026: 3
    // of them outlast it, beyond the 4 that do too.
    expect(before[1]).toMatchObject({ leftOver: 11.5, days: 4.5 });

    await corrected(ada, "2025-03-15", on);
    const after = await carryOversOf(ada, annual);
    expect(after.map(yearText)).toEqual([
      "2026-01-01 2026-12-31",
      "2027-01-01 2027-03-14",
      "2027-03-15 2028-03-14",
    ]);
    // 73 of 365 days, 5.
    expect(after[1]).toMatchObject({
      cutFrom: { start: "2026-03-15", end: "2027-03-14" },
      leftOver: 12,
      days: 5,
    });
    await corrected(ada, "2025-03-01", on);
    expect(await carryOversOf(ada, annual)).toEqual(before);
  });

  it("has it go where no days are left, with its Carry-over, and closes it again with them", async () => {
    const { annual, ada } = await switched();
    const before = await carryOversOf(ada, annual);

    await corrected(ada, "2024-12-20", on);
    const without = await carryOversOf(ada, annual);
    expect(without.map(yearText)).toEqual([
      "2026-01-01 2026-12-31",
      "2027-01-01 2027-12-19",
    ]);
    // Now itself cut down, so all that's left carries, whatever its Tiers.
    expect(without[1]).toMatchObject({
      id: before[2]!.id,
      cutFrom: { start: "2026-12-20", end: "2027-12-19" },
      rule: { tiers: [{ cap: "unlimited", expiryMonths: 12 }] },
    });
    expect((await changesOf(before[1]!.id)).at(-1)).toMatchObject({
      kind: "removed",
      reason: "Start date changed",
    });

    await corrected(ada, "2025-03-01", on);
    const again = await carryOversOf(ada, annual);
    const figures = ({ year }: { year: CarryOver }) => ({
      ...year,
      id: undefined,
      parts: year.parts?.map((part) => ({ ...part, partId: undefined })),
    });
    expect(again.map((year) => figures({ year }))).toEqual(
      before.map((year) => figures({ year })),
    );
    expect(await changesOf(again[1]!.id)).toMatchObject([
      {
        kind: "added",
        by: SYSTEM,
        reason: "Start date changed",
        before: null,
        after: { yearFirstDay: "2027-01-01", leftOver: 11.5 },
      },
    ]);
    expect(await makeCarryOvers(db, on)).toBe(0);
  });

  it("cuts the year from 1 January down after one by the Start date, and fits it too", async () => {
    const annual = await counted();
    const ada = await starts("2025-03-01");
    await makeCarryOvers(db, "2026-03-02");
    await movesTo(january);
    await makeCarryOvers(db, "2027-01-05");
    expect((await carryOversOf(ada, annual)).map(yearText)).toEqual([
      "2025-03-01 2026-02-28",
      "2026-03-01 2026-12-31",
    ]);
    await corrected(ada, "2025-03-15", "2027-02-01");
    expect(await carryOversOf(ada, annual)).toMatchObject([
      { yearLastDay: "2026-03-14", monthsAfterStart: 0 },
      {
        yearFirstDay: "2026-03-15",
        yearLastDay: "2026-12-31",
        cutFrom: { start: "2026-01-01", end: "2026-12-31" },
        // 292 of 365 days: 20, with the 5 carried in, lapsed on 14 June.
        leftOver: 20,
        days: 20,
      },
    ]);
  });

  it("leaves one with no closed Leave year by the Start date as it was", async () => {
    await movesTo(january);
    const annual = await counted();
    const ada = await starts("2025-03-01");
    await makeCarryOvers(db, "2026-01-05");
    const [before] = await carryOversOf(ada, annual);
    await corrected(ada, "2025-03-15", "2026-02-01");
    const [after] = await carryOversOf(ada, annual);
    expect(yearText(after!)).toBe(yearText(before!));
  });
});

describe("Days left of a cut-down Leave year", () => {
  // Started on 31 August, so that with 6 months their Leave years start on
  // the last day of February, the next ending on 28 February 2028.
  async function endingInFebruary(startDate: string) {
    await movesTo(january);
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );
    const annual = await counted({ carryOver: noCarryOver });
    const ada = await starts(startDate);
    await makeCarryOvers(db, "2027-01-05");
    await movesTo(byStart(6));
    return { annual, ada };
  }
  const usedFrom = async (ada: WorkerRecord, annual: string) =>
    (await balancesIn(ada, annual, 2027, "2028-02-01"))[0]!;

  it("may be used until the last day of the next, into a leap year too", async () => {
    const { annual, ada } = await endingInFebruary("2020-08-31");
    const [, open] = await balancesIn(ada, annual, 2026, "2027-02-01");
    expect(open).toMatchObject({
      bounds: { start: "2027-01-01", end: "2027-02-27" },
      yearEnd: { carried: 4, expiryDate: "2028-02-28" },
    });

    await makeCarryOvers(db, "2027-03-01");
    expect(await usedFrom(ada, annual)).toMatchObject({
      bounds: { start: "2027-02-28", end: "2028-02-28" },
      left: 29,
      entitlement: { uses: [{ unused: 4, expiryDate: "2028-02-28" }] },
    });
    const stored = await owner
      .selectFrom("carryOverTierParts")
      .innerJoin("carryOvers", "carryOvers.id", "carryOverId")
      .select("useBy")
      .where("anchor", "=", "2027-02-28")
      .execute();
    expect(stored).toEqual([{ useBy: "2028-02-28" }]);
  });

  it("still may once a corrected Start date redraws it, and no longer than it", async () => {
    const { annual, ada } = await endingInFebruary("2020-08-31");
    await makeCarryOvers(db, "2027-03-01");
    // Always the 28th: the next then ends on the 27th.
    await corrected(ada, "2020-08-28", "2027-03-10");
    expect(await usedFrom(ada, annual)).toMatchObject({
      bounds: { start: "2027-02-28", end: "2028-02-27" },
      entitlement: { uses: [{ expiryDate: "2028-02-27" }] },
    });
    await corrected(ada, "2020-08-30", "2027-03-10");
    expect(await usedFrom(ada, annual)).toMatchObject({
      bounds: { start: "2027-02-28", end: "2028-02-28" },
      entitlement: { uses: [{ expiryDate: "2028-02-28" }] },
    });
  });
});

describe("The Leave year before a Worker started", () => {
  it("isn't closed, so a Leave year that moves later isn't cut down after it", async () => {
    const annual = await counted({ carryOver: noCarryOver });
    const ada = await starts("2026-11-10");
    await makeCarryOvers(db, "2026-11-20");
    expect(await carryOversOf(ada, annual)).toEqual([]);

    await movesTo(january);
    const [open] = await balancesIn(ada, annual, 2026, "2026-11-20");
    expect(open).toMatchObject({
      bounds: { start: "2026-01-01", end: "2026-12-31" },
      entitlement: { days: 4, proRated: { from: "2026-11-10" } },
    });
    expect(open!.cutFrom).toBeUndefined();
  });

  it("is closed for a Type an Administrator adjusted in it, so that its days carry", async () => {
    const annual = await counted({
      carryOver: {
        tiers: [{ cap: unlimited, expiryMonths: 3 }],
        deficitCarries: false,
        protectedBy: [],
      },
    });
    const ada = await starts("2026-11-10");
    await adjusts(ada, annual, 2, "this", "2026-11-01");
    await makeCarryOvers(db, "2026-11-20");
    expect(await closedOf(ada, annual)).toEqual([
      { year: "2025-11-10 2026-11-09", leftOver: 2, days: 2 },
    ]);
  });
});

describe("While a Start date is being corrected", () => {
  /** Runs `write` while the Worker's lock is held, until `meanwhile` is done. */
  async function during<T>(
    worker: WorkerRecord,
    write: () => Promise<T>,
    meanwhile: () => Promise<void>,
  ) {
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    let locked = () => {};
    const isLocked = new Promise<void>((resolve) => (locked = resolve));
    const holding = db.transaction().execute(async (trx) => {
      await lockWorker(trx, worker.id);
      locked();
      await released;
    });
    await isLocked;
    let done = false;
    const writing = write().finally(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(done).toBe(false);
    await meanwhile();
    release();
    await holding;
    return writing;
  }

  it("an Adjustment waits, and is made for the Leave year as it now is", async () => {
    const { annual, ada } = await adrExample();
    const made = await during(
      ada,
      () => adjusts(ada, annual, 1, "this", june),
      async () => {
        // As the correction would leave their Copy, before it commits.
        await owner
          .updateTable("workerCopies")
          .set({ startDate: "2025-03-01" })
          .where("id", "=", ada.id)
          .execute();
        await sql`
          update carry_overs set year_first_day = '2025-03-01',
            year_last_day = '2026-02-28', anchor = '2026-03-01'
          where worker_id = ${ada.id}
        `.execute(owner);
      },
    );
    expect(made.leaveYearStart).toBe("2026-03-01");
  });

  it("an extension waits, and is refused where its Carry-over went", async () => {
    const { annual, ada } = await adrExample();
    const its = (await carryOversOf(ada, annual))[0]!;
    const result = await during(
      ada,
      () => extendsIt(its, ada),
      async () => {
        await owner.deleteFrom("carryOvers").where("id", "=", its.id).execute();
      },
    );
    expect(result).toEqual({ ok: false, failure: "notFound" });
  });

  it("the daily job waits, and closes the Leave years as they now are", async () => {
    const annual = await counted();
    const ada = await starts("2025-03-15");
    await during(
      ada,
      () => makeCarryOvers(db, "2026-03-16"),
      async () => {
        await owner
          .updateTable("workerCopies")
          .set({ startDate: "2025-03-01" })
          .where("id", "=", ada.id)
          .execute();
      },
    );
    expect((await carryOversOf(ada, annual)).map(yearText)).toEqual([
      "2025-03-01 2026-02-28",
    ]);
  });
});

/** Numbers from 0 to below 1, the same each run for a `seed`. */
function numbersFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

describe("After any run of corrections, switches and job runs", () => {
  it.each(Array.from({ length: 12 }, (_, index) => index + 1))(
    "each closed Leave year and Type has one Carry-over, none sharing a day, and none left to fix (run %i)",
    async (seed) => {
      const random = numbersFrom(seed * 7919);
      const below = (most: number) => Math.floor(random() * most);
      const sick = await counted({ carryOver: noCarryOver });
      const annual = await counted({ carryOver: twoTiers(sick) });
      const study = await counted({
        allowance: 10,
        carryOver: { ...upTo(5, 30), deficitCarries: true },
      });
      const ada = await starts(addDays("2023-01-01", below(700)));
      const taken: string[] = [];
      for (let piece = 0; piece < 10; piece++) {
        // Mondays, over five years.
        const first = addDays("2025-06-02", 7 * below(260));
        if (taken.includes(first)) continue;
        taken.push(first);
        const typeId = [sick, annual, study][below(3)]!;
        await asks(ada, typeId, first, addDays(first, below(5)));
      }
      let today = "2025-08-01";
      const steps: string[] = [];
      for (let step = 0; step < 12; step++) {
        const what = random();
        if (what < 0.1) {
          await adjusts(
            ada,
            [annual, study][below(2)]!,
            1 + below(3),
            random() < 0.5 ? "this" : "next",
            today,
          );
          steps.push(`${today}: adjusted`);
        } else if (what < 0.2) {
          const last = (await carryOversOf(ada, annual)).at(-1);
          if (last) await extendsIt(last, ada);
          steps.push(`${today}: extended`);
        } else if (what < 0.5) {
          today = addDays(today, 30 + below(330));
          await makeCarryOvers(db, today);
          steps.push(`${today}: job`);
        } else if (what < 0.68) {
          const leaveYear: LeaveYear =
            random() < 0.5
              ? { day: 1 + below(28), month: 1 + below(12) }
              : byStart(below(12));
          await movesTo(leaveYear);
          steps.push(`${today}: ${JSON.stringify(leaveYear)}`);
        } else {
          const by = [below(20), 365, below(365)][below(3)]!;
          const to = addDays(ada.startDate, random() < 0.5 ? by : -by);
          // Employed throughout: a year isn't closed for one who wasn't.
          const startDate = to > "2025-03-01" ? "2025-03-01" : to;
          if (startDate === ada.startDate) continue;
          await corrected(ada, startDate, today);
          steps.push(`${today}: started ${startDate}`);
        }
        const why = steps.join("; ");
        const its = await carryOversOf(ada, annual);
        for (const [index, year] of its.entries()) {
          expect(year.yearLastDay < today, why).toBe(true);
          if (index > 0) {
            expect(year.yearFirstDay, why).toBe(its[index - 1]!.anchor);
          }
        }
        for (const other of [sick, study]) {
          expect((await carryOversOf(ada, other)).map(yearText), why).toEqual(
            its.map(yearText),
          );
        }
        // Days passed on still name a Leave year they closed.
        const closedFrom = its.map(({ yearFirstDay }) => yearFirstDay);
        for (const { parts = [] } of [
          ...its,
          ...(await carryOversOf(ada, study)),
        ]) {
          for (const { carriedFrom, days } of parts) {
            if (days > 0 && carriedFrom) {
              expect(closedFrom, why).toContain(carriedFrom);
            }
          }
        }
        // Worked out again from scratch, each comes out as it is.
        const fixed = await db.transaction().execute((trx) =>
          fixCarryOversAgain(trx, {
            workerId: ada.id,
            from: "1900-01-01",
            to: "9999-12-31",
            cause: carryOverCauses.startDateChanged,
            today,
          }),
        );
        expect(fixed, why).toBe(0);
      }
    },
    60_000,
  );
});
