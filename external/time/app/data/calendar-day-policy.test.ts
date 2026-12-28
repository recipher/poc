// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent, TimeOffEvent, WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { createEntitlementsData } from "./entitlements.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// A Type counted per Leave year in calendar days (ADR 0119), as Brazil's 30
// days are: every day from the first to the last entered counts, and never
// a day outside them. Each case uses its own Type.

const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const timeOff = createTimeOffData(db, alice, publisher);
const today = "2026-06-15";

/** Mints a ULID-shaped id, none given twice. */
let ids = 0;
const idOf = (tag: string) =>
  `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

/** Receives a Worker as Worker publishes them, in Brazil unless said. */
async function received(overrides: Partial<WorkerRecord> = {}) {
  const worker: WorkerRecord = {
    id: idOf("W"),
    name: "Ada Lovelace",
    role: "Engineer",
    location: "Somewhere",
    status: "Active",
    email: `ada${ids}@example.com`,
    country: "BR",
    region: null,
    startDate: "2020-01-06",
    accountId: null,
    payGroupId: null,
    archived: false,
    version: ids,
    updatedAt: "2026-06-05T10:00:00.000Z",
    updatedBy: alice,
    ...overrides,
  };
  await receive(
    db,
    {
      source: "poc.worker",
      detailType: "Worker changed",
      detail: { id: idOf("E"), by: alice, worker },
    } as Parameters<typeof receive>[1],
    today,
  );
  return worker;
}

/** Holds Brazil's Holidays of 2027, on the dates given. */
const heldHolidays = (version: number, ...dates: string[]) =>
  receive(
    db,
    {
      source: "poc.holidays",
      detailType: "Holidays changed",
      detail: {
        id: idOf("E"),
        country: "BR",
        year: 2027,
        version,
        holidays: dates.map((date) => ({
          name: "A Holiday",
          date,
          regions: [],
        })),
      },
    },
    today,
  );

beforeEach(() => {
  publisher.published.length = 0;
});

const entitlements = createEntitlementsData(db, alice, publisher);

/** 22 Working days a Leave year, or as said. */
const inDays = (allowance = 22, accrual?: "monthly") =>
  ({
    ...thirtyDays,
    counting: {
      per: "leaveYear",
      unit: "days",
      allowance,
      carryOver: noCarryOver,
      ...(accrual && { accrual }),
    },
  }) satisfies TypeSettings;

/** The Policy at `country`'s layer, added if need be. */
async function policyOf(country: Country) {
  const held = await policies.policyAt(country, null);
  if (held) return held;
  const added = await policies.addPolicy(country, null);
  if (!added.ok) throw new Error(`${country} was refused`);
  return added.value;
}

/** Adds a Type, offered by no Policy yet. */
async function addedType(name: string) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  return added.value.id;
}

/** 30 calendar days a Leave year, given upfront, nothing carried over. */
const thirtyDays = {
  approval: false,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    unit: "calendarDays",
    allowance: 30,
    carryOver: noCarryOver,
  },
} as const satisfies TypeSettings;

/** A Type offered in Brazil by `settings`. */
async function offered(name: string, settings: TypeSettings = thirtyDays) {
  const typeId = await addedType(name);
  const { id } = await policyOf("BR");
  const set = await policies.setPolicyType(id, typeId, settings, today);
  if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  return { typeId, policyId: id };
}

/** Asks for the Worker's Time off of `typeId`, whole days unless said. */
const asked = (
  workerId: string,
  typeId: string,
  firstDay: string,
  lastDay: string,
  halves: { startsAfternoon?: boolean; endsMorning?: boolean } = {},
) =>
  timeOff.addTimeOff(
    {
      workerId,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
      ...halves,
    },
    today,
  );

/** As `asked`, failing the case if it's refused. */
async function added(...of: Parameters<typeof asked>) {
  const result = await asked(...of);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
  return result.value;
}

/** The Worker's Balance of `typeId` in the Leave year `year`, as My time off reads it. */
async function balanceOf(
  workerId: string,
  typeId: string,
  year = "2027",
  on = today,
) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), { policies, timeOff, today: on }),
    new Request(`http://time.test/my-time-off/${year}`),
    { workerId, year, path: "/my-time-off" },
  );
  return view.balances.find(
    (balance) => balance.year === Number(year) && balance.type.id === typeId,
  );
}

/** What the last Event published says of the Time off and its unit. */
const lastAnnounced = () => {
  const { detail } = publisher.published.at(-1) as TimeOffEvent;
  return { unit: detail.unit, days: detail.timeOff.days };
};

describe("a Type counted per Leave year in calendar days", () => {
  it("charges every day from the first to the last entered, and its Balance is in calendar days", async () => {
    const { typeId } = await offered("Annual leave in calendar days");
    const { id } = await received();

    // Monday 2 to Friday 6 August 2027, then Friday 13 to Monday 16.
    await added(id, typeId, "2027-08-02", "2027-08-06");
    expect(lastAnnounced()).toEqual({ unit: "calendarDays", days: 5 });
    await added(id, typeId, "2027-08-13", "2027-08-16");
    expect(lastAnnounced()).toEqual({ unit: "calendarDays", days: 4 });

    expect(await balanceOf(id, typeId)).toMatchObject({
      unit: "calendarDays",
      entitlement: { allowance: 30, days: 30 },
      booked: 9,
      left: 21,
    });
  });

  it("costs the same with a Holiday inside, whichever came first, leaving no Change", async () => {
    const { typeId } = await offered("Leave over a Holiday");
    const { id } = await received();
    const before = await added(id, typeId, "2027-09-06", "2027-09-10");
    publisher.published.length = 0;

    await heldHolidays(1, "2027-09-07", "2027-10-12");
    const after = await added(id, typeId, "2027-10-11", "2027-10-15");

    expect([before.days, after.days]).toEqual([5, 5]);
    expect((await timeOff.ownTimeOff(id, before.id, today))?.timeOff.days).toBe(
      5,
    );
    expect(
      (await timeOff.ownTimeOff(id, before.id, today))?.history,
    ).toHaveLength(1);
    expect(await balanceOf(id, typeId)).toMatchObject({ booked: 10, left: 20 });
  });

  it("takes no Half days", async () => {
    const { typeId } = await offered("Leave without Half days");
    const { id } = await received();

    expect(
      await asked(id, typeId, "2027-08-02", "2027-08-03", {
        startsAfternoon: true,
      }),
    ).toEqual({ ok: false, failure: "noHalfDays" });
  });

  it("is given whole to a Worker on a Working pattern, whose days off count too", async () => {
    const { typeId } = await offered("Leave for a part-timer");
    const { id } = await received();
    const { id: later } = await received();
    const patterns = createWorkingPatternsData(db, alice, publisher);
    const threeDays = [480, 480, 480, 0, 0, 0, 0];
    const before = await added(id, typeId, "2027-08-02", "2027-08-06");
    for (const workerId of [id, later]) {
      const set = await patterns.addPattern(
        { workerId, from: "2027-01-04", weeks: 1, minutes: threeDays },
        today,
      );
      expect(set.ok).toBe(true);
    }

    const after = await added(later, typeId, "2027-08-02", "2027-08-06");

    expect(after.days).toBe(5);
    expect((await timeOff.ownTimeOff(id, before.id, today))?.timeOff.days).toBe(
      5,
    );
    for (const workerId of [id, later]) {
      const balance = await balanceOf(workerId, typeId);
      expect(balance).toMatchObject({ entitlement: { days: 30 }, booked: 5 });
      expect(balance?.entitlement.proRated).toBeUndefined();
    }
  });

  it("rounds a joiner's or a leaver's share up to a whole day", async () => {
    const { typeId } = await offered("Leave for a part year");
    // 184 of 2027's 365 days: 15.12 of 30.
    const joiner = await received({ startDate: "2027-07-01" });
    // 100 of them: 8.22 of 30.
    const leaver = await received({ leavingDate: "2027-04-10" });

    expect((await balanceOf(joiner.id, typeId))?.entitlement.days).toBe(16);
    expect((await balanceOf(leaver.id, typeId))?.entitlement.days).toBe(9);
  });

  it("counts every day of the new dates when they're changed", async () => {
    const { typeId } = await offered("Leave moved");
    const { id } = await received();
    const booked = await added(id, typeId, "2027-08-02", "2027-08-06");

    const span = { firstDay: "2027-08-06", lastDay: "2027-08-16" };
    const change = {
      ...span,
      workerId: id,
      id: booked.id,
      startsAfternoon: false,
      endsMorning: false,
    };
    expect(
      await timeOff.changeOwnTimeOff({ ...change, endsMorning: true }, today),
    ).toMatchObject({ ok: false, failure: "noHalfDays" });
    expect(await timeOff.changeOwnTimeOff(change, today)).toMatchObject({
      ok: true,
      value: { days: 11 },
    });
  });
});

describe("changing a Type into or out of calendar days", () => {
  const refusal = (workers: number) => ({
    ok: false,
    failure: "countsInOpenYear",
    workers,
  });

  it("is refused, both ways, while an open Leave year has Time off of it", async () => {
    const { typeId, policyId } = await offered("Leave switched", inDays());
    const { id } = await received();
    const booked = await added(id, typeId, "2026-08-03", "2026-08-07");

    expect(
      await policies.setPolicyType(policyId, typeId, thirtyDays, today),
    ).toEqual(refusal(1));

    await timeOff.cancelOwnTimeOff({ workerId: id, id: booked.id }, today);
    expect(
      await policies.setPolicyType(policyId, typeId, thirtyDays, today),
    ).toMatchObject({ ok: true });

    await added(id, typeId, "2026-08-03", "2026-08-07");
    expect(
      await policies.setPolicyType(policyId, typeId, inDays(), today),
    ).toEqual(refusal(1));
    expect(await policies.clearPolicyType(policyId, typeId, today)).toEqual(
      refusal(1),
    );
    // Its Allowance may still change.
    expect(
      await policies.setPolicyType(
        policyId,
        typeId,
        { ...thirtyDays, counting: { ...thirtyDays.counting, allowance: 28 } },
        today,
      ),
    ).toMatchObject({ ok: true });
  });

  it("is refused while an open Leave year has an Adjustment of it", async () => {
    const { typeId, policyId } = await offered("Leave adjusted", inDays());
    const { id: workerId } = await received();
    const made = await entitlements.addAdjustment(
      { workerId, typeId, days: 2, reason: "Because", leaveYear: "this" },
      today,
    );
    expect(made.ok).toBe(true);

    expect(
      await policies.setPolicyType(policyId, typeId, thirtyDays, today),
    ).toEqual(refusal(1));
  });

  it("isn't refused for Workers it doesn't reach, or whose unit it leaves", async () => {
    const { typeId, policyId } = await offered("Leave elsewhere", inDays());
    const chile = await policyOf("CL");
    const set = await policies.setPolicyType(
      chile.id,
      typeId,
      inDays(15),
      today,
    );
    expect(set.ok).toBe(true);
    const { id } = await received({ country: "CL" });
    await added(id, typeId, "2026-08-03", "2026-08-07");

    expect(
      await policies.setPolicyType(policyId, typeId, thirtyDays, today),
    ).toMatchObject({ ok: true });
  });
});

describe("a Policy below one in calendar days", () => {
  it("inherits them, upfront and never pro-rated, and its own days inherit nothing of them", async () => {
    const typeId = await addedType("Leave inherited");
    const { id: base } = await policies.defaultPolicy();
    const { id: brazil } = await policyOf("BR");
    await policies.setPolicyType(base, typeId, thirtyDays, today);
    const { id } = await received();
    const set = await policies.setPolicyType(
      brazil,
      typeId,
      {
        ...thirtyDays,
        counting: {
          per: "leaveYear",
          allowance: 28,
          carryOver: noCarryOver,
        },
      },
      today,
    );
    expect(set.ok).toBe(true);

    await added(id, typeId, "2027-08-13", "2027-08-16");

    expect(await balanceOf(id, typeId)).toMatchObject({
      unit: "calendarDays",
      entitlement: { allowance: 28, days: 28 },
      booked: 4,
    });
  });

  it("isn't earned monthly in calendar days, though the layer above's Working days are", async () => {
    const typeId = await addedType("Leave below monthly");
    const { id: base } = await policies.defaultPolicy();
    const { id: brazil } = await policyOf("BR");
    await policies.setPolicyType(base, typeId, inDays(22, "monthly"), today);
    await policies.setPolicyType(brazil, typeId, thirtyDays, today);
    const { id } = await received();

    const balance = await balanceOf(id, typeId);

    expect(balance?.entitlement.days).toBe(30);
    expect(balance?.entitlement.shares).toBeUndefined();
  });

  it("is refused what calendar days don't take yet, even in the unit it inherits", async () => {
    const typeId = await addedType("Leave with Carry-over");
    const { id: base } = await policies.defaultPolicy();
    const { id: brazil } = await policyOf("BR");
    await policies.setPolicyType(base, typeId, thirtyDays, today);

    expect(
      await policies.setPolicyType(
        brazil,
        typeId,
        {
          ...thirtyDays,
          counting: {
            per: "leaveYear",
            allowance: 28,
            carryOver: {
              ...noCarryOver,
              tiers: [{ cap: 5, expiryMonths: null }],
            },
          },
        },
        today,
      ),
    ).toEqual({ ok: false, failure: "notInCalendarDays" });
  });
});

describe("a Type in calendar days beside what it doesn't take yet", () => {
  it("takes no Adjustment", async () => {
    const { typeId } = await offered("Leave never adjusted");
    const { id: workerId } = await received();

    expect(
      await entitlements.addAdjustment(
        { workerId, typeId, days: 2, reason: "Because", leaveYear: "this" },
        today,
      ),
    ).toEqual({ ok: false, failure: "inCalendarDays" });
  });
});

describe("a closed Leave year", () => {
  const nextYear = "2027-01-05";

  it("stays in the unit it closed in once its Type counts in calendar days", async () => {
    const { typeId, policyId } = await offered(
      "Leave closed in days",
      inDays(),
    );
    const { id } = await received();
    await added(id, typeId, "2026-07-31", "2026-08-04");
    await makeCarryOvers(db, nextYear);

    // The year still open has none of it, so it may change.
    expect(
      await policies.setPolicyType(policyId, typeId, thirtyDays, nextYear),
    ).toMatchObject({ ok: true });

    // Friday 31 July to Tuesday 4 August 2026: three Working days of 22.
    expect(await balanceOf(id, typeId, "2026", nextYear)).toMatchObject({
      unit: "days",
      entitlement: { days: 22 },
      taken: 3,
      left: 19,
    });
    expect(await balanceOf(id, typeId, "2027", nextYear)).toMatchObject({
      unit: "calendarDays",
      left: 30,
    });
  });

  it("has its Time off read, corrected and added to in the unit it closed in", async () => {
    const { typeId, policyId } = await offered(
      "Leave corrected late",
      inDays(),
    );
    const { id } = await received();
    const booked = await added(id, typeId, "2026-07-31", "2026-08-04");
    await makeCarryOvers(db, nextYear);
    await policies.setPolicyType(policyId, typeId, thirtyDays, nextYear);

    expect(
      (await timeOff.ownTimeOff(id, booked.id, nextYear))?.timeOff,
    ).toMatchObject({ unit: "days", days: 3 });
    // Friday 31 July to Thursday 6 August, then Friday 14 to Monday 17.
    expect(
      await timeOff.changeOwnTimeOff(
        {
          workerId: id,
          id: booked.id,
          firstDay: "2026-07-31",
          lastDay: "2026-08-06",
          startsAfternoon: false,
          endsMorning: false,
        },
        nextYear,
      ),
    ).toMatchObject({ ok: true, value: { unit: "days", days: 5 } });
    expect(await added(id, typeId, "2026-08-14", "2026-08-17")).toMatchObject({
      days: 2,
    });
    expect(await balanceOf(id, typeId, "2026", nextYear)).toMatchObject({
      unit: "days",
      taken: 7,
    });
  });

  it("closes in calendar days, carrying nothing over", async () => {
    const { typeId } = await offered("Leave closed in calendar days");
    const { id } = await received();
    await added(id, typeId, "2026-07-31", "2026-08-04");
    await makeCarryOvers(db, nextYear);

    expect(await balanceOf(id, typeId, "2026", nextYear)).toMatchObject({
      unit: "calendarDays",
      taken: 5,
      left: 25,
    });
    expect(await balanceOf(id, typeId, "2027", nextYear)).toMatchObject({
      left: 30,
    });
  });
});

describe("a Worker's move between a Country's Working days and another's calendar days", () => {
  it("counts their days to come as the Policy they're under now does", async () => {
    const { typeId } = await offered("Leave that moves");
    const { id: chile } = await policyOf("CL");
    await policies.setPolicyType(chile, typeId, inDays(), today);
    const worker = await received();
    // Friday 13 to Monday 16 August 2027.
    const booked = await added(worker.id, typeId, "2027-08-13", "2027-08-16");
    const daysNow = async () =>
      (await timeOff.ownTimeOff(worker.id, booked.id, today))?.timeOff.days;

    await received({ ...worker, country: "CL", version: 1000 });
    expect(await daysNow()).toBe(2);
    await received({ ...worker, country: "BR", version: 1001 });
    expect(await daysNow()).toBe(4);
  });
});

describe("an Account Archived, its Policy playing no part", () => {
  it("has its Workers' days to come counted as their Country's Policy does", async () => {
    const { typeId } = await offered("Leave by Account", inDays());
    const accountId = idOf("A");
    const account = (version: number, archived: boolean) =>
      receive(
        db,
        {
          source: "poc.account",
          detailType: archived ? "Account archived" : "Account added",
          detail: {
            id: idOf("E"),
            by: alice,
            account: {
              id: accountId,
              name: `An Account ${ids}`,
              country: "BR",
              region: null,
              archived,
              version,
              updatedAt: "2026-06-05T10:00:00.000Z",
              updatedBy: alice,
            },
          },
        } as unknown as Parameters<typeof receive>[1],
        today,
      );
    await account(1, false);
    const own = await policies.addPolicy("BR", accountId);
    if (!own.ok) throw new Error("The Account's Policy was refused");
    await policies.setPolicyType(own.value.id, typeId, thirtyDays, today);
    const { id } = await received({ accountId });
    // Friday 13 to Monday 16 August 2027.
    const booked = await added(id, typeId, "2027-08-13", "2027-08-16");
    expect(booked.days).toBe(4);

    await account(2, true);

    expect(
      (await timeOff.ownTimeOff(id, booked.id, today))?.timeOff,
    ).toMatchObject({ unit: "days", days: 2 });
  });
});

describe("a Type in calendar days that protects another's days", () => {
  it("protects the Working days it covered, not its days off", async () => {
    const { typeId: sickness } = await offered("Illness in calendar days");
    const { typeId } = await offered("Leave protected by it", {
      ...inDays(),
      counting: {
        ...inDays().counting,
        carryOver: {
          ...noCarryOver,
          protectedBy: [{ typeId: sickness, expiryMonths: null }],
        },
      },
    });
    const { id } = await received();
    // Friday 31 July to Tuesday 4 August 2026: 5 days, 3 of them Working days.
    await added(id, sickness, "2026-07-31", "2026-08-04");

    const forecast = await balanceOf(id, typeId, "2026", "2026-12-01");
    expect(forecast?.yearEnd).toMatchObject({ protected: 3 });
    await makeCarryOvers(db, "2027-01-05");
    const next = await balanceOf(id, typeId, "2027", "2027-01-05");
    expect(
      next?.entitlement.carryOvers?.flatMap(({ parts = [] }) =>
        parts.map(({ days }) => days),
      ),
    ).toEqual([3]);
  });
});
