// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { createEntitlementsData } from "./entitlements.server.ts";
import { policyPageData } from "./policy-page.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// Adjustments, Carry-overs and Protected days keep the unit they were
// made or fixed in (ADR 0086). A Balance in the other unit converts them
// at the Worker's average working day on the amount's own date: the day
// an Adjustment was made, or the first day of the Leave year a Carry-over
// goes into. Rounded up, to a minute in hours and a half day in days.
// Each case uses its own Countries.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const timeOff = createTimeOffData(db, alice, publisher);
const entitlements = createEntitlementsData(db, alice, publisher);
const patterns = createWorkingPatternsData(db, alice, publisher);
const today = "2026-06-15";

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;

/** Adds the Policy for `country`, failing the case if it's refused. */
async function addedPolicy(country: Country) {
  const result = await policies.addPolicy(country, null);
  if (!result.ok) throw new Error(`${country} was refused`);
  return result.value;
}

/** Adds a Type, offered by no Policy yet. */
async function addedType(name: string) {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  return added.value;
}

/** Sets `settings` for the Type in the Policy, failing the case if refused. */
async function set(policyId: string, typeId: string, settings: TypeSettings) {
  const result = await policies.setPolicyType(policyId, typeId, settings);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
}

/** `allowance` a Leave year in `unit`, nothing carrying over. */
const counted = (unit: "days" | "hours", allowance: number): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting: { per: "leaveYear", unit, allowance, carryOver: noCarryOver },
});

/** A Policy for `country` offering a new Type in `unit`. */
async function typeIn(
  country: Country,
  unit: "days" | "hours",
  allowance: number,
) {
  const policy = await addedPolicy(country);
  const type = await addedType(`Leave in ${country}`);
  await set(policy.id, type.id, counted(unit, allowance));
  return { policy, type };
}

/** Makes an Adjustment for this Leave year, failing the case if refused. */
async function adjusted(
  workerId: string,
  typeId: string,
  amount: { days: number } | { minutes: number },
) {
  const made = await entitlements.addAdjustment(
    { workerId, typeId, ...amount, reason: "Because", leaveYear: "this" },
    today,
  );
  if (!made.ok) throw new Error(`Refused: ${JSON.stringify(made)}`);
  return made.value;
}

/** The Worker's Balance of `typeId` in the Leave year 2026, as My time off reads it. */
async function balance2026(workerId: string, typeId: string) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), {
      policies,
      timeOff,
      today,
      workingPatterns: patterns,
    }),
    new Request(`http://time.test/my-time-off/2026`),
    { workerId, year: "2026", path: "/my-time-off" },
  );
  return view.balances.find(
    ({ year, type }) => year === 2026 && type.id === typeId,
  );
}

describe("an Adjustment to a Type counted in hours", () => {
  it("is made in hours and minutes, and its Balance adds them", async () => {
    const { type } = await typeIn("KZ", "hours", 6000);
    const aigerim = worker("Aigerim Seitkali");

    const made = await adjusted(aigerim.id, type.id, { minutes: 90 });

    expect(made).toMatchObject({ unit: "hours", days: 90 });
    expect(await balance2026(aigerim.id, type.id)).toMatchObject({
      unit: "hours",
      entitlement: { days: 6090 },
      left: 6090,
    });
  });

  it("is refused in days, or in anything but whole minutes; one in days is refused minutes", async () => {
    const hours = await typeIn("PY", "hours", 6000);
    const days = await addedType("Leave in days in PY");
    await set(hours.policy.id, days.id, counted("days", 20));
    const rodrigo = worker("Rodrigo Benítez");
    const adjust = (typeId: string, amount: object) =>
      entitlements.addAdjustment(
        {
          workerId: rodrigo.id,
          typeId,
          ...amount,
          reason: "Because",
          leaveYear: "this",
        },
        today,
      );

    expect(await adjust(hours.type.id, { days: 1 })).toEqual({
      ok: false,
      failure: "wrongUnit",
    });
    expect(await adjust(hours.type.id, { minutes: 1.5 })).toEqual({
      ok: false,
      failure: "notWholeMinutes",
    });
    expect(await adjust(hours.type.id, { minutes: 0 })).toEqual({
      ok: false,
      failure: "notWholeMinutes",
    });
    expect(await adjust(days.id, { minutes: 60 })).toEqual({
      ok: false,
      failure: "wrongUnit",
    });
  });
});

describe("a Balance converting an Adjustment in the other unit", () => {
  it("in hours, converts one in days at the Standard day, up to a minute", async () => {
    const { policy, type } = await typeIn("CM", "days", 20);
    await policies.setStandardDay(policy.id, 445, today);
    const brice = worker("Brice Ngono");
    await adjusted(brice.id, type.id, { days: 1.5 });

    await set(policy.id, type.id, counted("hours", 9000));

    // 1.5 × 7h 25m = 667.5, rounded up.
    expect(await balance2026(brice.id, type.id)).toMatchObject({
      unit: "hours",
      entitlement: { days: 9000 + 668 },
    });
  });

  it("in hours, converts one in days at the Working pattern's average day on the day it was made", async () => {
    const { policy, type } = await typeIn("VN", "days", 20);
    const lan = worker("Nguyễn Thị Lan");
    // Monday to Thursday, 7h 30m: 2 days are 15h.
    const added = await patterns.addPattern(
      {
        workerId: lan.id,
        from: "2026-01-05",
        weeks: 1,
        minutes: [450, 450, 450, 450, 0, 0, 0],
      },
      today,
    );
    if (!added.ok) throw new Error("The pattern was refused");
    await adjusted(lan.id, type.id, { days: 2 });

    await set(policy.id, type.id, counted("hours", 9000));

    // 150h pro-rated to 30h of 40h from 5 January: 9000 × (4 + 361 ×
    // 3/4) ÷ 365 = 6774.7, up to 6775; the Adjustment whole.
    expect(await balance2026(lan.id, type.id)).toMatchObject({
      entitlement: { days: 6775 + 900 },
    });
  });

  it("on the Policy page, converts one in days at the Working pattern's average day too", async () => {
    const { policy, type } = await typeIn("UG", "days", 20);
    const grace = worker("Grace Nakato");
    // Monday to Thursday, 7h 30m: 2 days are 15h.
    const added = await patterns.addPattern(
      {
        workerId: grace.id,
        from: "2026-01-05",
        weeks: 1,
        minutes: [450, 450, 450, 450, 0, 0, 0],
      },
      today,
    );
    if (!added.ok) throw new Error("The pattern was refused");
    await adjusted(grace.id, type.id, { days: 2 });

    await set(policy.id, type.id, counted("hours", 9000));

    const page = await policyPageData(
      policies,
      entitlements,
      policy,
      { view: "settings", page: 1 },
      today,
    );
    // As on My time off: 6775 pro-rated, and the Adjustment's 15h.
    expect(
      page.workers
        .find(({ id }) => id === grace.id)
        ?.entitlements.find((entry) => entry.type.id === type.id),
    ).toMatchObject({ entitlement: { days: 6775 + 900 } });
  });

  it("in days, converts one in hours at the Standard day, up to a half day", async () => {
    const { policy, type } = await typeIn("LK", "hours", 9600);
    const nimal = worker("Nimal Perera");
    // 8h 1m, of the 8h Standard day: 1 day and a minute, so 1.5 days.
    await adjusted(nimal.id, type.id, { minutes: 481 });

    await set(policy.id, type.id, counted("days", 20));

    expect(await balance2026(nimal.id, type.id)).toMatchObject({
      unit: "days",
      entitlement: { days: 21.5 },
    });
  });
});

describe("a counted day the server a deploy behind wrote without minutes", () => {
  it("counts in a Balance in hours at the Worker's Standard day, as the backfill fills it", async () => {
    const { policy, type } = await typeIn("SB", "hours", 9000);
    await policies.setStandardDay(policy.id, 450, today);
    const esther = worker("Esther Maetala");
    // Monday to Thursday at 10h: an average working day of 10h.
    const added = await patterns.addPattern(
      {
        workerId: esther.id,
        from: "2026-01-05",
        weeks: 1,
        minutes: [600, 600, 600, 600, 0, 0, 0],
      },
      today,
    );
    if (!added.ok) throw new Error("The pattern was refused");
    const author = { id: "auth0|alice", name: "Alice", email: "a@b.c" };
    await owner
      .insertInto("timeOff")
      .values({
        id: "01KH000000000000000000SB01",
        workerId: esther.id,
        typeId: type.id,
        state: "approved",
        firstDay: "2026-07-06",
        lastDay: "2026-07-06",
        createdBy: author,
        updatedBy: author,
      })
      .execute();
    await owner
      .insertInto("timeOffDays")
      .values({
        timeOffId: "01KH000000000000000000SB01",
        date: "2026-07-06",
        amount: "1",
      })
      .execute();

    expect(await balance2026(esther.id, type.id)).toMatchObject({
      booked: 450,
    });
  });
});
