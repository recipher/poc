// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  AccountRecord,
  SnapshotHoliday,
  TimeEvent,
  WorkerRecord,
} from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { DayCount } from "../lib/day-counts.ts";
import {
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
} from "../lib/policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

// Which days a Type in calendar days counts (ADR 0119), as Russia leaves out
// Holidays and Uruguay the weekly rest day too. Each case uses its own Type,
// and a year of its own where it holds Holidays.

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const timeOff = createTimeOffData(db, alice, publisher);
const today = "2026-06-15";

const every: DayCount = { days: "every" };
const exceptHolidays: DayCount = { days: "exceptHolidays" };
const exceptSundays: DayCount = {
  days: "exceptHolidaysAndRestDay",
  restDay: 7,
};

let ids = 0;
/** Mints a ULID-shaped id, none given twice. */
const idOf = (tag: string) =>
  `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

const receiving = (event: unknown) =>
  receive(db, event as Parameters<typeof receive>[1], today);

/** Receives a Worker as Worker publishes them, in Uruguay unless said. */
async function received(overrides: Partial<WorkerRecord> = {}) {
  const worker: WorkerRecord = {
    id: idOf("W"),
    name: "Ada Lovelace",
    role: "Engineer",
    location: "Somewhere",
    status: "Active",
    email: `ada${ids}@example.com`,
    country: "UY",
    region: null,
    startDate: "2020-01-06",
    accountId: null,
    payGroupId: null,
    archived: false,
    version: 1,
    updatedAt: "2026-06-05T10:00:00.000Z",
    updatedBy: alice,
    ...overrides,
  };
  await receiving({
    source: "poc.worker",
    detailType: "Worker changed",
    detail: { id: idOf("E"), by: alice, worker },
  });
  return worker;
}

/** Holds Uruguay's Holidays of the year `dates` are in, on those dates alone. */
const heldHolidays = (
  year: number,
  dates: readonly string[],
  regions: string[] = [],
) =>
  receiving({
    source: "poc.holidays",
    detailType: "Holidays changed",
    detail: {
      id: idOf("E"),
      country: "UY",
      year,
      version: (ids += 1),
      holidays: dates.map((date): SnapshotHoliday => ({
        name: "A Holiday",
        date,
        regions,
      })),
    },
  });

/** 30 calendar days a Leave year, counted by `dayCount`. */
const counting = (
  dayCount?: DayCount,
  of: Partial<PerLeaveYear> = {},
): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    unit: "calendarDays",
    allowance: 30,
    carryOver: noCarryOver,
    ...(dayCount && { dayCount }),
    ...of,
  },
});

/** The Policy at `country`'s layer, or `accountId`'s in it, added if need be. */
async function policyOf(country: Country, accountId: string | null = null) {
  const held = await policies.policyAt(country, accountId);
  if (held) return held.id;
  const added = await policies.addPolicy(country, accountId);
  if (!added.ok) throw new Error(`${country} was refused`);
  return added.value.id;
}

async function set(policyId: string, typeId: string, settings: TypeSettings) {
  const result = await policies.setPolicyType(
    policyId,
    typeId,
    settings,
    today,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
}

/** Adds a Type, set in Uruguay's Policy by `settings`, if any. */
async function offered(name: string, settings?: TypeSettings) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  if (settings) await set(await policyOf("UY"), added.value.id, settings);
  return added.value.id;
}

const asked = (
  workerId: string,
  typeId: string,
  firstDay: string,
  lastDay: string,
) =>
  timeOff.addTimeOff(
    {
      workerId,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
  );

async function added(...of: Parameters<typeof asked>) {
  const result = await asked(...of);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

/** What the Worker's Time off comes to now, and how many Changes it has. */
async function now(workerId: string, id: string) {
  const own = await timeOff.ownTimeOff(workerId, id, today);
  return { days: own?.timeOff.days, changes: own?.history.length };
}

describe("a Type that says which calendar days count", () => {
  it("costs 4, 4 and 3 from Friday to Monday, and a Holiday inside nothing in the last two", async () => {
    // Fridays 6 and 13 August 2027; Monday 16 is a Holiday.
    await heldHolidays(2027, ["2027-08-16"]);
    const costs = [];
    for (const [index, dayCount] of [
      every,
      exceptHolidays,
      exceptSundays,
    ].entries()) {
      const typeId = await offered(`Counted ${index}`, counting(dayCount));
      const { id } = await received();
      const plain = await added(id, typeId, "2027-08-06", "2027-08-09");
      const over = await added(id, typeId, "2027-08-13", "2027-08-16");
      costs.push([plain.days, over.days]);
    }

    expect(costs).toEqual([
      [4, 4],
      [4, 3],
      [3, 2],
    ]);
  });

  it("leaves out only the Holidays of the Worker's own Country and Region", async () => {
    await heldHolidays(2028, ["2028-08-14"], ["UY-MO"]);
    const typeId = await offered("By Region");
    await set(
      (await policies.defaultPolicy()).id,
      typeId,
      counting(exceptHolidays),
    );
    const cost = async (worker: Partial<WorkerRecord>) => {
      const { id } = await received(worker);
      return (await added(id, typeId, "2028-08-11", "2028-08-14")).days;
    };

    expect(await cost({ region: "UY-MO" })).toBe(3);
    expect(await cost({ region: "UY-SA" })).toBe(4);
    expect(await cost({ country: "PY", region: null })).toBe(4);
  });

  it("is refused where every day of it is left out", async () => {
    const typeId = await offered("On a Sunday", counting(exceptSundays));
    const { id } = await received();

    expect(await asked(id, typeId, "2027-08-08", "2027-08-08")).toEqual({
      ok: false,
      failure: "noDaysCounted",
    });
  });

  it("counts new dates, and Open Absence once it ends, the same way", async () => {
    const typeId = await offered("Moved and ended", counting(exceptSundays));
    const { id: workerId } = await received();
    const booked = await added(workerId, typeId, "2027-09-03", "2027-09-03");
    const halves = { startsAfternoon: false, endsMorning: false };

    expect(
      await timeOff.changeOwnTimeOff(
        {
          workerId,
          id: booked.id,
          firstDay: "2027-09-03",
          lastDay: "2027-09-06",
          ...halves,
        },
        today,
      ),
    ).toMatchObject({ ok: true, value: { days: 3 } });

    // From Friday 12 June 2026: today is Monday 15.
    const open = await timeOff.addOpenAbsence(
      { workerId, typeId, firstDay: "2026-06-12", startsAfternoon: false },
      today,
    );
    if (!open.ok) throw new Error("Open Absence was refused");
    expect(
      (await timeOff.standingDays(workerId, "2026-06-01", today, today)).map(
        ({ date }) => date,
      ),
    ).toEqual(["2026-06-12", "2026-06-13", "2026-06-15"]);
    expect(
      await timeOff.endOpenAbsence(
        {
          workerId,
          id: open.value.id,
          lastDay: "2026-06-22",
          endsMorning: false,
        },
        today,
      ),
    ).toMatchObject({ ok: true, value: { days: 9 } });
  });
});

describe("a Holiday added, moved or removed", () => {
  it("Recounts days to come only where the Day count leaves Holidays out", async () => {
    const all = await offered("Every day, Recounted", counting(every));
    const without = await offered("No Holidays", counting(exceptHolidays));
    const { id: one } = await received();
    const { id: other } = await received();
    // Monday 4 to Sunday 10 June 2029.
    const span = ["2029-06-04", "2029-06-10"] as const;
    const kept = await added(one, all, ...span);
    const counted = await added(other, without, ...span);
    const read = async () => [
      await now(one, kept.id),
      await now(other, counted.id),
    ];

    // A Saturday, so no Working day.
    await heldHolidays(2029, ["2029-06-09"]);
    expect(await read()).toEqual([
      { days: 7, changes: 1 },
      { days: 6, changes: 2 },
    ]);
    await heldHolidays(2029, ["2029-06-05", "2029-06-06"]);
    expect(await read()).toEqual([
      { days: 7, changes: 1 },
      { days: 5, changes: 3 },
    ]);
    await heldHolidays(2029, []);
    expect(await read()).toEqual([
      { days: 7, changes: 1 },
      { days: 7, changes: 4 },
    ]);
  });
});

describe("a layer that sets the Type", () => {
  it("sets its Day count, every day where it says none, though its unit is left to the layer above", async () => {
    const typeId = await offered("By layer");
    await set(
      (await policies.defaultPolicy()).id,
      typeId,
      counting(exceptSundays),
    );
    const inherits: PerLeaveYear = {
      per: "leaveYear",
      allowance: 30,
      carryOver: noCarryOver,
    };
    const policyId = await policyOf("UY");
    const cost = async () => {
      const { id: workerId } = await received();
      const { id, days } = await added(
        workerId,
        typeId,
        "2027-08-06",
        "2027-08-09",
      );
      await timeOff.cancelOwnTimeOff({ workerId, id }, today);
      return days;
    };

    expect(await cost()).toBe(3);
    await set(policyId, typeId, { ...counting(), counting: inherits });
    expect(await cost()).toBe(4);
    const { changes } = await policies.policyChanges(policyId, 1);
    expect(changes[0]!.after[typeId]).not.toHaveProperty("dayCount");
  });

  it("is refused another while an open Leave year has Time off of it", async () => {
    const typeId = await offered("Switched", counting(exceptHolidays));
    const policyId = await policyOf("UY");
    const change = (dayCount: DayCount) =>
      policies.setPolicyType(policyId, typeId, counting(dayCount), today);
    expect(await change(exceptSundays)).toMatchObject({ ok: true });

    const { id: workerId } = await received();
    const booked = await added(workerId, typeId, "2026-08-07", "2026-08-10");

    expect(await change({ ...exceptSundays, restDay: 5 })).toEqual({
      ok: false,
      failure: "countsInOpenYear",
      workers: 1,
    });
    await timeOff.cancelOwnTimeOff({ workerId, id: booked.id }, today);
    expect(await change(every)).toMatchObject({ ok: true });
    const { changes } = await policies.policyChanges(policyId, 1);
    expect(changes[0]!.before).toMatchObject({
      [typeId]: { dayCount: exceptSundays },
    });
  });

  it("stops counting by it once its Account is Archived, Recounting days to come", async () => {
    const typeId = await offered("By Account", counting(every));
    const account = {
      id: idOf("A"),
      name: "Northwind Traders",
      ownerEmail: "owner@northwind.test",
      country: "UY",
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
      updatedAt: "2026-06-05T10:00:00.000Z",
      updatedBy: alice,
    } satisfies AccountRecord;
    const receivedAccount = (record: AccountRecord) =>
      receiving({
        source: "poc.account",
        detailType: "Account changed",
        detail: { id: idOf("E"), by: alice, account: record },
      });
    await receivedAccount(account);
    await set(
      await policyOf("UY", account.id),
      typeId,
      counting(exceptSundays),
    );
    const { id } = await received({ accountId: account.id });
    const booked = await added(id, typeId, "2027-08-06", "2027-08-09");
    expect(booked.days).toBe(3);

    await receivedAccount({ ...account, archived: true, version: 2 });

    expect(await now(id, booked.id)).toEqual({ days: 4, changes: 2 });
  });
});

describe("a closed Leave year", () => {
  it("keeps the Day count it closed by", async () => {
    const nextYear = "2027-01-05";
    const typeId = await offered("Closed", counting(exceptSundays));
    const { id: workerId } = await received();
    const booked = await added(workerId, typeId, "2026-08-07", "2026-08-07");
    await makeCarryOvers(db, nextYear);
    const result = await policies.setPolicyType(
      await policyOf("UY"),
      typeId,
      counting(every),
      nextYear,
    );
    expect(result.ok).toBe(true);

    expect(
      await timeOff.changeOwnTimeOff(
        {
          workerId,
          id: booked.id,
          firstDay: "2026-08-07",
          lastDay: "2026-08-10",
          startsAfternoon: false,
          endsMorning: false,
        },
        nextYear,
      ),
    ).toMatchObject({ ok: true, value: { days: 3 } });
  });
});
