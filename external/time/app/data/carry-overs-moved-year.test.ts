// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { AccountRecord, WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { balanceRowsOf } from "../lib/balances.ts";
import {
  type CarryOverRule,
  type LeaveYear,
  noCarryOver,
  type TypeSettings,
} from "../lib/policies.ts";
import { readWorkerYear } from "../lib/worker-year.server.ts";
import { makeCarryOvers, readCarryOvers } from "./carry-overs.server.ts";
import { remindCarryOvers } from "./carry-over-reminders.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { entitlementsPageData } from "./entitlements-page.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";

// A Leave year that moves (ADR 0106): closed Leave years stay as they are,
// and the redrawn one that overlaps the last of them counts only from the
// day after it, with its share of the Allowance, all of what's left of it
// carrying. 2026 is closed on 5 January 2027, a Leave year from 1 January
// of 25 days of which 5 carry for 3 months, and moves in June 2027.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const time = createTimeData(db);

const closedOn = "2027-01-05";
const movedOn = "2027-06-01";

const fiveForThreeMonths: CarryOverRule = {
  tiers: [{ cap: 5, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy: [],
};

type PerLeaveYear = Extract<TypeSettings["counting"], { per: "leaveYear" }>;

const perYear = (counting: Partial<PerLeaveYear> = {}): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance: 25,
    carryOver: fiveForThreeMonths,
    ...counting,
  },
});

let types = 0;
/** A new Type the Default Policy counts by `counting`, since 2026. */
async function counted(counting?: Partial<PerLeaveYear>, approval = true) {
  types += 1;
  const added = await policies.addType({
    name: `Leave ${types}`,
    family: "leave",
  });
  if (!added.ok) throw new Error("The Type was refused");
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(
    id,
    added.value.id,
    { ...perYear(counting), approval },
    "2026-01-01",
  );
  return added.value.id;
}

let accounts = 0;
/** A new Account in Great Britain. */
async function account() {
  accounts += 1;
  const record: AccountRecord = {
    id: `01KH00000000000000000MYA${String(accounts).padStart(2, "0")}`,
    name: `Northwind ${accounts}`,
    ownerEmail: `owner-${accounts}@example.com`,
    country: "GB",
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
    updatedAt: "2025-01-01T00:00:00.000Z",
    updatedBy: alice,
  };
  await receive(
    db,
    {
      source: "poc.account",
      detailType: "Account added",
      detail: { id: eventId(), by: alice, account: record },
    },
    "2026-01-01",
  );
  return record.id;
}

/** Adds a Policy of `country`, or its `accountId`'s, from `leaveYear`. */
async function policyFrom(
  leaveYear: LeaveYear,
  country: Country,
  accountId: string | null = null,
) {
  const added = await policies.addPolicy(country, accountId);
  if (!added.ok) throw new Error("The Policy was refused");
  await policies.setLeaveYear(added.value.id, leaveYear);
}

/** Starts the Default Policy's Leave year on `leaveYear`. */
async function movesTo(leaveYear: LeaveYear) {
  const { id } = await policies.defaultPolicy();
  const moved = await policies.setLeaveYear(id, leaveYear);
  if (!moved.ok) throw new Error("The Leave year was refused");
}

const january: LeaveYear = { day: 1, month: 1 };
const march: LeaveYear = { day: 1, month: 3 };
const april: LeaveYear = { day: 1, month: 4 };

let events = 0;
const eventId = () => {
  events += 1;
  return `01KH000000000000000MY${String(events).padStart(5, "0")}`;
};

/** Worker announces `worker` as it is now. */
const announced = (worker: WorkerRecord, on: string) =>
  receive(
    db,
    {
      source: "poc.worker",
      detailType: worker.version === 1 ? "Worker added" : "Worker changed",
      detail: { id: eventId(), by: alice, worker },
    },
    on,
  );

let workers = 0;
/** A new Worker in Great Britain, started on `startDate`. */
async function starts(startDate: string): Promise<WorkerRecord> {
  workers += 1;
  const number = String(workers).padStart(3, "0");
  const worker: WorkerRecord = {
    id: `01KH00000000000000000MY${number}`,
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
  await announced(worker, "2026-01-01");
  return worker;
}

const timeOffOf = ({ id, name, email }: WorkerRecord) =>
  createTimeOffData(db, { id, name, email }, memoryPublisher());

/** Asks for Leave of the Type `typeId`, from `firstDay` to `lastDay`. */
async function asks(
  worker: WorkerRecord,
  typeId: string,
  firstDay: string,
  lastDay: string,
) {
  const added = await timeOffOf(worker).addTimeOff(
    {
      workerId: worker.id,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    "2026-01-01",
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
}

/** The Worker's Carry-overs of `typeId`, oldest first. */
const carryOversOf = async ({ id }: { id: string }, typeId: string) =>
  (await readCarryOvers(db, [id])).filter(
    (carryOver) => carryOver.typeId === typeId,
  );

/** Each Leave year of theirs closed for `typeId`, with what was left and carried. */
const closedOf = async (worker: { id: string }, typeId: string) =>
  (await carryOversOf(worker, typeId)).map(
    ({ yearFirstDay, yearLastDay, leftOver, days }) => ({
      year: `${yearFirstDay} ${yearLastDay}`,
      leftOver,
      days,
    }),
  );

/**
 * The Worker's Balances of `typeId` as My time off shows them, in each
 * Leave year the calendar years `named` name, on `today`.
 */
async function balancesOf(
  worker: WorkerRecord,
  typeId: string,
  today: string,
  named = [2026, 2027, 2028],
) {
  const timeOff = timeOffOf(worker);
  const found = (await timeOff.workerPolicy(worker.id))!;
  const pages = [];
  for (const year of named) {
    const read = await readWorkerYear(
      { time, timeOff, policies },
      found,
      year,
      today,
    );
    pages.push(
      ...read!.view.balances.filter(
        (balance) => balance.year === year && balance.type.id === typeId,
      ),
    );
  }
  return pages;
}

const figuresOf = async (...of: Parameters<typeof balancesOf>) =>
  (await balancesOf(...of)).map(
    ({ year, bounds, entitlement, taken, booked, awaiting, left }) => ({
      named: year,
      year: `${bounds.start} ${bounds.end}`,
      entitlement: entitlement.days,
      used: taken + booked + awaiting,
      left,
    }),
  );

beforeEach(async () => {
  await sql`
    truncate carry_overs, policy_type_counting_since,
      worker_type_counting_since, policy_types cascade
  `.execute(owner);
  await sql`delete from policies where country is not null`.execute(owner);
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  await movesTo(january);
});

/** Each way a Worker's Leave year moves from 1 January to 1 April. */
const moves: Record<string, (worker: WorkerRecord) => Promise<unknown>> = {
  "their Policy's Leave year": () => movesTo(april),
  "their Country": async (worker) => {
    await policyFrom(april, "JP");
    return announced(
      { ...worker, country: "JP", version: worker.version + 1 },
      movedOn,
    );
  },
  "their Account": async (worker) => {
    const accountId = await account();
    await policyFrom(april, "GB", accountId);
    return announced(
      { ...worker, accountId, version: worker.version + 1 },
      movedOn,
    );
  },
};

describe("A Leave year moved from 1 January to 1 April", () => {
  it.each(Object.keys(moves))(
    "by %s counts every day of Time off once, and closes each Leave year once for each Type",
    async (what) => {
      const annual = await counted();
      const study = await counted({ allowance: 10 });
      const ada = await starts("2025-03-03");
      // 5 days each, in 2026, then before and after 1 April 2027.
      await asks(ada, annual, "2026-11-02", "2026-11-06");
      await asks(ada, annual, "2027-02-01", "2027-02-05");
      await asks(ada, annual, "2027-05-10", "2027-05-14");
      await makeCarryOvers(db, closedOn);

      await moves[what]!(ada);
      await makeCarryOvers(db, movedOn);

      // 1 January to 31 March: 90 of 365 days, 6.2 of 25 rounded up to 6.5,
      // with the 5 carried out of 2026, less 5.
      expect(await closedOf(ada, annual)).toEqual([
        { year: "2026-01-01 2026-12-31", leftOver: 20, days: 5 },
        { year: "2027-01-01 2027-03-31", leftOver: 6.5, days: 6.5 },
      ]);
      // 2.5 of 10, and the 5 carried, which had to be used by 31 March.
      expect(await closedOf(ada, study)).toEqual([
        { year: "2026-01-01 2026-12-31", leftOver: 10, days: 5 },
        { year: "2027-01-01 2027-03-31", leftOver: 2.5, days: 2.5 },
      ]);
      expect(await figuresOf(ada, annual, movedOn)).toEqual([
        {
          named: 2026,
          year: "2026-01-01 2026-12-31",
          entitlement: 25,
          used: 5,
          left: 20,
        },
        {
          named: 2026,
          year: "2027-01-01 2027-03-31",
          entitlement: 11.5,
          used: 5,
          left: 6.5,
        },
        {
          named: 2027,
          year: "2027-04-01 2028-03-31",
          entitlement: 31.5,
          used: 5,
          left: 26.5,
        },
        {
          named: 2028,
          year: "2028-04-01 2029-03-31",
          entitlement: 25,
          used: 0,
          left: 25,
        },
      ]);
      expect(await makeCarryOvers(db, movedOn)).toBe(0);
    },
  );
});

/** ADR 0106's: 25 days on 1 January, started on 1 March 2025, 2026 closed. */
async function adrExample() {
  const annual = await counted({ carryOver: noCarryOver });
  const ada = await starts("2025-03-01");
  return { annual, ada };
}

describe("ADR 0106's example, moved to 1 March in June 2027", () => {
  it("counts the year from 1 March 2026 only from 1 January to 28 February 2027, 59 of 365 days, 4.5, and carries it all", async () => {
    const { annual, ada } = await adrExample();
    await makeCarryOvers(db, closedOn);
    await movesTo(march);
    await makeCarryOvers(db, movedOn);

    const [, cutDown] = await carryOversOf(ada, annual);
    expect(cutDown).toMatchObject({
      yearFirstDay: "2027-01-01",
      yearLastDay: "2027-02-28",
      cutFrom: { start: "2026-03-01", end: "2027-02-28" },
      allowance: 25,
      leftOver: 4.5,
      days: 4.5,
      rule: {
        tiers: [{ cap: "unlimited", expiryMonths: 12 }],
        deficitCarries: true,
        protectedBy: [],
      },
    });
    const [, short, next] = await balancesOf(ada, annual, movedOn);
    expect(short!.entitlement).toMatchObject({
      days: 4.5,
      proRated: { from: "2027-01-01", cutDown: true, days: 59, of: 365 },
    });
    expect(short!.yearEnd).toMatchObject({ carried: 4.5, lapse: 0 });
    // All 25 of the next, with the 4.5, usable until its last day.
    expect(next).toMatchObject({
      bounds: { start: "2027-03-01", end: "2028-02-29" },
      left: 29.5,
      entitlement: { uses: [{ unused: 4.5, expiryDate: "2028-02-29" }] },
    });
  });

  it("takes what they took beyond it off the next", async () => {
    const { annual, ada } = await adrExample();
    await asks(ada, annual, "2027-02-01", "2027-02-08");
    await makeCarryOvers(db, closedOn);
    await movesTo(march);
    await makeCarryOvers(db, movedOn);

    expect(await closedOf(ada, annual)).toEqual([
      { year: "2026-01-01 2026-12-31", leftOver: 25, days: 0 },
      { year: "2027-01-01 2027-02-28", leftOver: -1.5, days: -1.5 },
    ]);
    const next = (await figuresOf(ada, annual, movedOn, [2027]))[0]!;
    expect(next.left).toBe(23.5);
  });
});

describe("A cut-down Leave year", () => {
  it("passes on the days carried into it by their own use-by date", async () => {
    const annual = await counted({
      carryOver: {
        tiers: [{ cap: 5, expiryMonths: 6 }],
        deficitCarries: false,
        protectedBy: [],
      },
    });
    const ada = await starts("2025-03-01");
    await makeCarryOvers(db, closedOn);
    await movesTo(april);
    await makeCarryOvers(db, movedOn);

    const [, cutDown] = await carryOversOf(ada, annual);
    expect(cutDown).toMatchObject({
      leftOver: 11.5,
      days: 6.5,
      parts: [{ passing: true, days: 5, useBy: "2027-06-30" }],
    });
    const [, , next] = await balancesOf(ada, annual, movedOn);
    expect(next!.left).toBe(36.5);
    // Then the 5 lapse, and the 6.5 don't.
    const [, , later] = await balancesOf(ada, annual, "2027-07-01");
    expect(later!.left).toBe(31.5);
  });

  it("keeps days carried into it for good, for good", async () => {
    const annual = await counted({
      carryOver: {
        tiers: [{ cap: 5, expiryMonths: null }],
        deficitCarries: false,
        protectedBy: [],
      },
    });
    const ada = await starts("2025-03-01");
    await makeCarryOvers(db, closedOn);
    await movesTo(april);
    const forecast = (await balancesOf(ada, annual, "2027-02-01"))[1]!;
    expect(forecast.yearEnd).toMatchObject({
      carried: 6.5,
      passing: 5,
      lapse: 0,
      cutDown: true,
      expiryDate: "2028-03-31",
    });
    await makeCarryOvers(db, movedOn);

    const [, cutDown] = await carryOversOf(ada, annual);
    expect(cutDown).toMatchObject({
      leftOver: 11.5,
      days: 6.5,
      parts: [{ passing: true, days: 5, useBy: null, protectorTypeId: null }],
    });
    const [, , next] = await balancesOf(ada, annual, movedOn);
    expect(next!.left).toBe(36.5);
    // The next closes by the Policy's own Tier: 5 of the 30 that are left
    // once the 6.5 have lapsed.
    await makeCarryOvers(db, "2028-04-05");
    expect((await carryOversOf(ada, annual))[2]).toMatchObject({
      yearFirstDay: "2027-04-01",
      leftOver: 30,
      days: 5,
    });
  });

  it("takes an Adjustment made for the Leave year it's part of", async () => {
    const annual = await counted({ carryOver: noCarryOver });
    const ada = await starts("2025-03-01");
    await makeCarryOvers(db, closedOn);
    await createEntitlementsData(db, alice, memoryPublisher()).addAdjustment(
      {
        workerId: ada.id,
        typeId: annual,
        days: 1,
        reason: "Worked a Holiday",
        leaveYear: "this",
      },
      "2027-01-10",
    );
    await movesTo(april);
    await makeCarryOvers(db, movedOn);
    expect((await closedOf(ada, annual))[1]).toEqual({
      year: "2027-01-01 2027-03-31",
      leftOver: 7.5,
      days: 7.5,
    });
  });

  it("is fixed again as the short year it is, when Time off in it or a date of the Worker's changes", async () => {
    const annual = await counted({ carryOver: noCarryOver });
    const ada = await starts("2025-03-01");
    await makeCarryOvers(db, closedOn);
    await movesTo(april);
    await makeCarryOvers(db, movedOn);

    await asks(ada, annual, "2027-02-01", "2027-02-02");
    expect((await closedOf(ada, annual))[1]).toMatchObject({
      leftOver: 4.5,
      days: 4.5,
    });
    // Started partway through it: 1 February to 31 March, 59 of 365 days.
    const later = { ...ada, startDate: "2027-02-01", version: 2 };
    await announced(later, movedOn);
    expect((await carryOversOf(ada, annual))[1]).toMatchObject({
      cutFrom: { start: "2026-04-01", end: "2027-03-31" },
      leftOver: 2.5,
      days: 2.5,
    });
  });
});

describe("A reminder of days carried into a cut-down Leave year", () => {
  it.each([
    ["once it's closed", true],
    ["before the job closes it", false],
  ])("says how many outlast it unused, %s", async (_, closes) => {
    const annual = await counted();
    const ada = await starts("2025-03-01");
    // 2 of the 5 carried, which lapse after 31 March, past its end.
    await asks(ada, annual, "2027-02-01", "2027-02-02");
    await makeCarryOvers(db, closedOn);
    await movesTo(march);
    if (closes) await makeCarryOvers(db, "2027-03-05");
    await owner.deleteFrom("outbox").execute();

    await remindCarryOvers(db, "2027-03-10");
    const sent = await owner.selectFrom("outbox").selectAll().execute();
    // Everyone's, theirs once.
    expect(
      sent
        .map(({ detail }) => detail as { workerId: string })
        .filter(({ workerId }) => workerId === ada.id),
    ).toMatchObject([{ unusedDays: 3, lastDay: "2027-03-31" }]);
  });
});

describe("A change undone", () => {
  it("before the daily job runs leaves no trace", async () => {
    const annual = await counted();
    const ada = await starts("2025-03-01");
    await makeCarryOvers(db, closedOn);
    const before = await figuresOf(ada, annual, movedOn);

    await movesTo(april);
    expect(await figuresOf(ada, annual, movedOn)).not.toEqual(before);
    await movesTo(january);

    expect(await makeCarryOvers(db, movedOn)).toBe(0);
    expect(await figuresOf(ada, annual, movedOn)).toEqual(before);
  });

  it("after it leaves the short year closed, and cuts the next down in its turn", async () => {
    const annual = await counted({ carryOver: noCarryOver });
    const ada = await starts("2025-03-01");
    await makeCarryOvers(db, closedOn);
    await movesTo(april);
    await makeCarryOvers(db, movedOn);
    await movesTo(january);

    // 1 April to 31 December, 275 of 365 days: 18.8, rounded up to 19,
    // with the 6.5.
    expect(await figuresOf(ada, annual, movedOn)).toMatchObject([
      { named: 2026, year: "2026-01-01 2026-12-31", entitlement: 25 },
      { named: 2026, year: "2027-01-01 2027-03-31", entitlement: 6.5 },
      { named: 2027, year: "2027-04-01 2027-12-31", entitlement: 25.5 },
      { named: 2028, year: "2028-01-01 2028-12-31", entitlement: 25 },
    ]);
    await makeCarryOvers(db, "2028-01-05");
    expect(await closedOf(ada, annual)).toEqual([
      { year: "2026-01-01 2026-12-31", leftOver: 25, days: 0 },
      { year: "2027-01-01 2027-03-31", leftOver: 6.5, days: 6.5 },
      // The 6.5 keep their own date, 31 March 2028, so pass through beside.
      { year: "2027-04-01 2027-12-31", leftOver: 25.5, days: 19 },
    ]);

    // Each names the short year it came from by its own last day, on the
    // card and in the reminder, though both began in 2027.
    const on = "2028-03-10";
    const [in2028] = await balancesOf(ada, annual, on, [2028]);
    expect(balanceRowsOf(in2028!, on)).toMatchObject({
      carried: [
        { label: "Carried from the year to 31 Mar 2027", left: 6.5 },
        { label: "Carried from the year to 31 Dec 2027", left: 19 },
      ],
      outlasting: [],
    });
    await owner.deleteFrom("outbox").execute();
    await remindCarryOvers(db, on);
    const sent = await owner.selectFrom("outbox").selectAll().execute();
    expect(
      sent
        .map(({ detail }) => detail as { workerId: string })
        .filter(({ workerId }) => workerId === ada.id),
    ).toMatchObject([
      {
        unusedDays: 6.5,
        lastDay: "2028-03-31",
        carriedFromYear: 2027,
        carriedFrom: { firstDay: "2027-01-01", lastDay: "2027-03-31" },
      },
    ]);
  });
});

describe("A Worker with no closed Leave year", () => {
  it("is worked out afresh when it moves", async () => {
    const annual = await counted();
    const ada = await starts("2027-02-01");
    await makeCarryOvers(db, closedOn);
    await movesTo(april);

    // Employed for 59 of the 365 days to 31 March 2027, none cut off.
    const [first, second] = await balancesOf(ada, annual, "2027-02-02");
    expect(first).toMatchObject({
      bounds: { start: "2026-04-01", end: "2027-03-31" },
      entitlement: { days: 4.5, proRated: { from: "2027-02-01" } },
    });
    expect(first!.cutFrom).toBeUndefined();
    expect(second!.bounds).toEqual({ start: "2027-04-01", end: "2028-03-31" });
  });
});

describe("The Entitlements page", () => {
  const page = async (worker: WorkerRecord, today: string) =>
    (
      await entitlementsPageData(
        createEntitlementsData(db, alice, memoryPublisher()),
        policies,
        { query: worker.name, page: 1, view: "entitlements", adjustments: 20 },
        today,
        (workerId, years) => time.workingCalendarInput(workerId, years),
      )
    ).rows[0]!;

  it("shows a cut-down Leave year's dates and share, and that all that's left of it carries over", async () => {
    const annual = await counted();
    const ada = await starts("2025-03-01");
    await makeCarryOvers(db, closedOn);
    await movesTo(april);

    const { current, next, entitlements } = await page(ada, "2027-02-01");
    expect({ current, next }).toEqual({
      current: { start: "2027-01-01", end: "2027-03-31" },
      next: { start: "2027-04-01", end: "2028-03-31" },
    });
    const its = entitlements.find(({ type }) => type.id === annual)!;
    expect(its).toMatchObject({
      closed: { current: false, next: false },
      current: { days: 11.5, proRated: { cutDown: true, days: 90, of: 365 } },
      next: { days: 25 },
      // The 5 carried into it have to be used by then.
      forecast: {
        left: 11.5,
        carried: 6.5,
        lapse: 5,
        cutDown: true,
        expiryDate: "2028-03-31",
      },
    });
  });

  it("cuts next Leave year's Accrual by what pauses it, however late in it", async () => {
    const pauses = await counted({}, false);
    const annual = await counted({
      allowance: 24,
      accrual: "monthly",
      pausedBy: [pauses],
    });
    const ada = await starts("2025-03-01");
    // More than a year after today.
    await asks(ada, pauses, "2028-11-06", "2028-11-19");

    const { entitlements } = await page(ada, "2027-01-10");
    const its = entitlements.find(({ type }) => type.id === annual)!;
    expect(its.next.paused).toMatchObject({ days: 14 });
  });
});
