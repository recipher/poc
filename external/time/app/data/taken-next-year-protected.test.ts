// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeEach, describe, expect, it } from "vitest";

import { asWorkforceManager } from "../../db/decide-as-shown.ts";
import { leaveYearHolding } from "../lib/leave-year.ts";
import {
  doesNotCount,
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
  unlimited,
} from "../lib/policies.ts";
import { leaveYearPolicies } from "../test/leave-year-policies.ts";
import {
  countExpiringCarryOvers,
  remindCarryOvers,
} from "./carry-over-reminders.server.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { leaveYearFigures } from "./leave-year-figures.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

// Protected days of a Type whose leave can be taken only from the next Leave
// year (ADR 0125): the days carried into a Leave year, kept as it ends.

const { db, owner, received, annual, typeNamed, policyAt, set } =
  await leaveYearPolicies({ startDate: "2019-03-04", allowance: 20 });
await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(owner);

const approver = createTimeOffData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);
const uncounted: TypeSettings = {
  approval: false,
  backdating: "unlimited",
  counting: doesNotCount,
};
const sick = await typeNamed("Sickness");
const typeId = await typeNamed("Annual leave");
const belgium = await policyAt("BE");
await set(belgium, sick, uncounted);
const nextYear = annual({
  accrual: "monthly",
  canBeTaken: "nextYear",
  carryOver: {
    ...noCarryOver,
    tiers: [{ cap: unlimited, expiryMonths: 12 }],
    protectedBy: [{ typeId: sick, expiryMonths: 24 }],
  },
} satisfies Partial<PerLeaveYear>);

beforeEach(async () => {
  await set(belgium, typeId, nextYear);
  await db.deleteFrom("outbox").execute();
});

/** Time off of the Worker's, entered once it has ended. */
async function off(
  workerId: string,
  firstDay: string,
  lastDay: string,
  of = sick,
) {
  const added = await approver.addTimeOff(
    {
      workerId,
      typeId: of,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    lastDay,
    { recording: { roles: asWorkforceManager } },
  );
  if (!added.ok) throw new Error(JSON.stringify(added));
  return added.value;
}

const outOf = async (workerId: string, year: number) =>
  (await readCarryOvers(db, [workerId])).find(
    (carryOver) =>
      carryOver.typeId === typeId && carryOver.yearLastDay === `${year}-12-31`,
  )!;

const balanceIn = async (workerId: string, year: number, on: string) => {
  const figures = await leaveYearFigures(db, [workerId], {
    today: on,
    years: ({ leaveYears }) => [leaveYearHolding(leaveYears, `${year}-07-01`)],
  });
  return figures
    .get(workerId)!
    .years[0]!.balances.find(({ type }) => type.id === typeId)!;
};

const reminders = async () =>
  (
    await db
      .selectFrom("outbox")
      .select("detail")
      .where("detailType", "=", "Carry-over expiring")
      .execute()
  ).map(({ detail }) => detail as unknown as Record<string, unknown>);

/** A Worker with 2026's 20 days to take in 2027. */
async function carriedInto2027() {
  const worker = await received("BE");
  await makeCarryOvers(db, "2027-01-01");
  return worker;
}

describe("carried days, as the Leave year they were carried into ends", () => {
  it("are kept for the 24 months the Policy gives where the Worker was ill all through it, beside what it earned", async () => {
    const { id } = await carriedInto2027();
    await off(id, "2027-01-04", "2027-12-31");
    const expected = await balanceIn(id, 2028, "2027-12-31");

    await makeCarryOvers(db, "2028-01-01");
    const carryOver = await outOf(id, 2027);
    expect(carryOver).toMatchObject({
      leftOver: 40,
      days: 20,
      parts: [
        {
          protectorName: "Sickness",
          passing: false,
          useBy: "2029-12-31",
          days: 20,
        },
      ],
    });
    const fixed = await balanceIn(id, 2028, "2028-01-01");
    expect(fixed.left).toBe(40);
    expect(expected.left).toBe(40);
    expect(expected.entitlement.carryOvers).toMatchObject([
      { leftOver: 40, days: 20, parts: [{ days: 20, useBy: "2029-12-31" }] },
    ]);
    // Nothing of 2027 lapsed.
    expect((await balanceIn(id, 2027, "2028-01-01")).entitlement.lapse).toBe(0);

    // Ill again all through 2028: what 2027 earned is kept, and what's
    // Protected already passes on with its own date.
    await off(id, "2028-01-03", "2028-12-29");
    await makeCarryOvers(db, "2029-01-01");
    expect(await outOf(id, 2028)).toMatchObject({
      leftOver: 60,
      days: 20,
      parts: [
        { passing: true, useBy: "2029-12-31", days: 20 },
        { passing: false, useBy: "2030-12-31", days: 20 },
      ],
    });
    // The oldest lapse in 2029, however ill the Worker is.
    await off(id, "2029-01-01", "2029-12-31");
    await makeCarryOvers(db, "2030-01-01");
    expect(await outOf(id, 2029)).toMatchObject({
      leftOver: 60,
      days: 20,
      parts: [
        { passing: true, useBy: "2030-12-31", days: 20 },
        { passing: false, useBy: "2031-12-31", days: 20 },
      ],
    });
  });

  it("are kept only as far as it covered, and fixed again by the choice and rule stored", async () => {
    const worker = await carriedInto2027();
    const { id } = worker;
    const ill = await off(id, "2027-03-01", "2027-03-05");
    await makeCarryOvers(db, "2028-01-01");
    expect(await outOf(id, 2027)).toMatchObject({
      leftOver: 25,
      days: 20,
      parts: [{ covered: 5, days: 5 }],
    });

    // Whatever the Policy says since.
    await set(belgium, typeId, annual());
    const corrected = await approver.correctTimeOff(
      {
        roles: asWorkforceManager,
        id: ill.id,
        workerId: id,
        firstDay: "2027-03-01",
        lastDay: "2027-03-10",
        startsAfternoon: false,
        endsMorning: false,
      },
      "2028-01-10",
    );
    expect(corrected.ok).toBe(true);
    expect(await outOf(id, 2027)).toMatchObject({
      leftOver: 28,
      days: 20,
      parts: [{ covered: 8, days: 8 }],
    });
    expect((await balanceIn(id, 2027, "2028-01-10")).entitlement.lapse).toBe(
      12,
    );

    // 1 October to 31 December 2026 is 92 of 365 days: 20 × 92/365 = 5.04,
    // up to 5.5 carried into 2027, all of them kept.
    await received("BE", { startDate: "2026-10-01" }, worker, "2028-01-10");
    expect(await outOf(id, 2027)).toMatchObject({
      leftOver: 25.5,
      days: 20,
      parts: [{ covered: 8, days: 5.5 }],
    });
    // And they left before it ended: nothing carries.
    await received(
      "BE",
      { startDate: "2026-10-01", leavingDate: "2027-12-01" },
      worker,
      "2028-01-10",
    );
    expect(await outOf(id, 2027)).toMatchObject({
      days: 0,
      parts: [{ days: 0 }],
    });
  });

  it("are left to lapse for a Type taken as it's earned, whose own days are kept", async () => {
    await set(
      belgium,
      typeId,
      annual({
        carryOver: {
          tiers: [{ cap: 5, expiryMonths: 12 }],
          deficitCarries: false,
          protectedBy: [{ typeId: sick, expiryMonths: 24 }],
        },
      }),
    );
    const { id } = await carriedInto2027();
    await off(id, "2027-03-01", "2027-03-05");
    await makeCarryOvers(db, "2028-01-01");
    expect(await outOf(id, 2027)).toMatchObject({
      leftOver: 20,
      days: 5,
      parts: [{ days: 5 }],
    });
    expect((await balanceIn(id, 2027, "2028-01-10")).entitlement.lapse).toBe(5);
  });
});

describe("reminding a Worker of days carried", () => {
  it("counts only those that would lapse, then the Protected ones before their own date", async () => {
    const [ill, allYear] = [await carriedInto2027(), await carriedInto2027()];
    await off(ill.id, "2027-03-01", "2027-03-05");
    await off(allYear.id, "2027-01-04", "2027-12-10");
    const on = "2027-12-10";
    expect(await countExpiringCarryOvers(db, ill.id, on)).toBe(1);
    expect(await countExpiringCarryOvers(db, allYear.id, on)).toBe(0);
    await remindCarryOvers(db, on);
    const said = (await reminders()).filter(({ workerId }) =>
      [ill.id, allYear.id].includes(String(workerId)),
    );
    expect(said).toMatchObject([
      { workerId: ill.id, unusedDays: 15, lastDay: "2027-12-31" },
    ]);

    await makeCarryOvers(db, "2028-01-01");
    await makeCarryOvers(db, "2029-01-01");
    await db.deleteFrom("outbox").execute();
    await remindCarryOvers(db, "2029-12-10");
    expect(await reminders()).toContainEqual(
      expect.objectContaining({
        workerId: ill.id,
        unusedDays: 5,
        lastDay: "2029-12-31",
        protectedBy: "Sickness",
      }),
    );
  });
});
