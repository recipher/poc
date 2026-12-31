// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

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

// Days carried that lapse partway through a Leave year, of a Type whose leave
// can be taken only from the next (ADR 0125): kept as the last Leave year
// before that ends, as far as sickness covered it.

const { db, owner, entitlements, received, annual, typeNamed, policyAt, set } =
  await leaveYearPolicies({ startDate: "2019-03-04", allowance: 20 });
await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(owner);

const approver = createTimeOffData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);
const sick = await typeNamed("Sickness");
const typeId = await typeNamed("Annual leave");
const belgium = await policyAt("BE");
await set(belgium, sick, {
  approval: false,
  backdating: "unlimited",
  counting: doesNotCount,
} satisfies TypeSettings);

/** 20 days a calendar year, taken from the next, for `expiryMonths`. */
const lasting = (expiryMonths: number) =>
  set(
    belgium,
    typeId,
    annual({
      accrual: "monthly",
      canBeTaken: "nextYear",
      carryOver: {
        ...noCarryOver,
        tiers: [{ cap: unlimited, expiryMonths }],
        protectedBy: [{ typeId: sick, expiryMonths: 24 }],
      },
    } satisfies Partial<PerLeaveYear>),
  );

/** Sickness of the Worker's, recorded on `on`. */
async function off(
  workerId: string,
  firstDay: string,
  lastDay: string,
  on = lastDay,
) {
  const added = await approver.addTimeOff(
    {
      workerId,
      typeId: sick,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    on,
    { recording: { roles: asWorkforceManager } },
  );
  if (!added.ok) throw new Error(JSON.stringify(added));
  return added.value;
}

/** What the end of `year` carried of the Worker's Annual leave. */
async function outOf(workerId: string, year: number) {
  const {
    leftOver,
    days,
    parts = [],
  } = (await readCarryOvers(db, [workerId])).find(
    (carryOver) =>
      carryOver.typeId === typeId && carryOver.yearLastDay === `${year}-12-31`,
  )!;
  return {
    leftOver,
    days,
    parts: parts.map(({ passing, useBy, days }) => [
      passing ? "passed on" : "protected",
      useBy,
      days,
    ]),
  };
}

const balanceIn = async (workerId: string, year: number, on: string) => {
  const figures = await leaveYearFigures(db, [workerId], {
    today: on,
    years: ({ leaveYears }) => [leaveYearHolding(leaveYears, `${year}-07-01`)],
  });
  return figures
    .get(workerId)!
    .years[0]!.balances.find(({ type }) => type.id === typeId)!;
};

/** A Worker with 2026's 20 days to take from 2027, for `expiryMonths`. */
async function carriedInto2027(expiryMonths: number) {
  await lasting(expiryMonths);
  const { id } = await received("BE");
  await makeCarryOvers(db, "2027-01-01");
  return id;
}

describe("days carried for 13 months, as the first Leave year they're in ends", () => {
  it("are kept where the Worker was ill all through it, as was expected, and never lapse in the next", async () => {
    const id = await carriedInto2027(13);
    await off(id, "2027-01-04", "2027-12-31");
    const expected = await balanceIn(id, 2028, "2027-12-31");
    const forecast = (await balanceIn(id, 2027, "2027-12-31")).yearEnd;

    await makeCarryOvers(db, "2028-01-01");
    expect(await outOf(id, 2027)).toEqual({
      leftOver: 40,
      days: 20,
      parts: [["protected", "2029-12-31", 20]],
    });
    const fixed = await balanceIn(id, 2028, "2028-01-01");
    expect(expected.left).toBe(40);
    expect(fixed.left).toBe(40);
    expect(expected.entitlement.carryOvers).toMatchObject([
      { leftOver: 40, days: 20, parts: [{ days: 20, useBy: "2029-12-31" }] },
    ]);
    expect(forecast).toMatchObject({ protected: 20, carried: 20, lapse: 0 });
    expect((await balanceIn(id, 2027, "2028-01-01")).yearEnd).toMatchObject({
      protected: 20,
      carried: 20,
      lapse: 0,
    });
    expect((await balanceIn(id, 2028, "2028-02-01")).left).toBe(40);

    // Ill again all through 2028: what's Protected passes on, never twice.
    await off(id, "2028-01-03", "2028-12-29");
    await makeCarryOvers(db, "2029-01-01");
    expect((await outOf(id, 2028)).parts).toEqual([
      ["passed on", "2029-12-31", 20],
      ["protected", "2030-12-31", 20],
    ]);
  });

  it("are kept only as far as it covered, and the rest lapse on their date", async () => {
    const id = await carriedInto2027(13);
    await off(id, "2027-03-01", "2027-03-05");
    await makeCarryOvers(db, "2028-01-01");
    expect((await outOf(id, 2027)).parts).toEqual([
      ["passed on", "2028-01-31", 15],
      ["protected", "2029-12-31", 5],
    ]);
    expect((await balanceIn(id, 2028, "2028-01-31")).left).toBe(40);
    const { left, entitlement } = await balanceIn(id, 2028, "2028-02-01");
    expect(left).toBe(25);
    expect(entitlement.lapse).toBe(15);
  });

  it("are corrected, with what's left of them, where sickness is recorded late or withdrawn, on down the chain", async () => {
    const id = await carriedInto2027(13);
    await makeCarryOvers(db, "2028-01-01");
    await makeCarryOvers(db, "2029-01-01");
    const unprotected = {
      leftOver: 40,
      days: 20,
      parts: [
        ["passed on", "2028-01-31", 20],
        ["protected", "2029-12-31", 0],
      ],
    };
    expect(await outOf(id, 2027)).toEqual(unprotected);
    expect((await outOf(id, 2028)).leftOver).toBe(40);

    const ill = await off(id, "2027-03-01", "2027-03-05", "2029-01-10");
    expect(await outOf(id, 2027)).toEqual({
      ...unprotected,
      parts: [
        ["passed on", "2028-01-31", 15],
        ["protected", "2029-12-31", 5],
      ],
    });
    // Those 5 didn't lapse in January 2028 after all, so 2028 passes them on.
    expect(await outOf(id, 2028)).toMatchObject({
      leftOver: 45,
      parts: [
        ["passed on", "2029-12-31", 5],
        ["passed on", "2029-01-31", 20],
        ["protected", "2030-12-31", 0],
      ],
    });

    const withdrawn = await approver.cancelTimeOff(
      { workerId: id, id: ill.id, reason: "Not ill" },
      "2029-01-10",
    );
    expect(withdrawn.ok).toBe(true);
    expect(await outOf(id, 2027)).toEqual(unprotected);
    expect((await outOf(id, 2028)).leftOver).toBe(40);
  });
});

it("days carried for 18 months are protected as the last Leave year before they lapse ends", async () => {
  const id = await carriedInto2027(18);
  await off(id, "2027-03-01", "2027-03-05");
  await makeCarryOvers(db, "2028-01-01");
  expect((await outOf(id, 2027)).parts).toEqual([
    ["passed on", "2028-06-30", 15],
    ["protected", "2029-12-31", 5],
  ]);
});

it("days carried for 24 months aren't protected as the first Leave year ends, but are as the second does", async () => {
  const id = await carriedInto2027(24);
  await off(id, "2027-01-04", "2027-12-31");
  await makeCarryOvers(db, "2028-01-01");
  expect(await outOf(id, 2027)).toEqual({
    leftOver: 40,
    days: 20,
    parts: [
      ["passed on", "2028-12-31", 20],
      ["protected", "2029-12-31", 0],
    ],
  });
  await off(id, "2028-03-06", "2028-03-10");
  await makeCarryOvers(db, "2029-01-01");
  expect((await outOf(id, 2028)).parts).toEqual([
    ["passed on", "2029-12-31", 20],
    ["protected", "2030-12-31", 5],
  ]);
});

describe("reminding a Worker of days that lapse soon after the Leave year ends", () => {
  const remindedOn = async (on: string, workerIds: readonly string[]) => {
    await db.deleteFrom("outbox").execute();
    await remindCarryOvers(db, on);
    return (
      await db
        .selectFrom("outbox")
        .select("detail")
        .where("detailType", "=", "Carry-over expiring")
        .execute()
    )
      .map(({ detail }) => detail as unknown as Record<string, unknown>)
      .filter(({ workerId }) => workerIds.includes(String(workerId)));
  };
  /** One Worker ill for a week of 2027, and one for all of it. */
  const someAndAll = async (expiryMonths: number) => {
    const some = await carriedInto2027(expiryMonths);
    const all = await carriedInto2027(expiryMonths);
    await off(some, "2027-03-01", "2027-03-05");
    await off(all, "2027-01-04", "2027-12-10");
    return { some, all };
  };

  it("leaves out those its Time off would keep, while it runs", async () => {
    // Reminders start 28 days before: of a date put back from 31 December to
    // 10 January, while the Leave year still runs.
    const { some, all } = await someAndAll(12);
    for (const workerId of [some, all]) {
      const carryOver = (await readCarryOvers(db, [workerId])).find(
        (its) => its.typeId === typeId,
      )!;
      const extended = await entitlements.extendCarryOver({
        workerId,
        typeId,
        carryOverId: carryOver.id,
        part: { tier: 1, partId: null },
        extensionDays: 10,
        reason: "Agreed",
      });
      expect(extended).toEqual({ ok: true });
    }
    const on = "2027-12-20";
    expect(await countExpiringCarryOvers(db, all, on)).toBe(0);
    expect(await countExpiringCarryOvers(db, some, on)).toBe(1);
    expect(await remindedOn(on, [some, all])).toMatchObject([
      { workerId: some, unusedDays: 15, lastDay: "2028-01-10" },
    ]);
  });

  it("leaves out those it kept, once it has ended", async () => {
    const { some, all } = await someAndAll(13);
    await makeCarryOvers(db, "2028-01-01");
    const on = "2028-01-10";
    expect(await countExpiringCarryOvers(db, all, on)).toBe(0);
    expect(await remindedOn(on, [some, all])).toMatchObject([
      { workerId: some, unusedDays: 15, lastDay: "2028-01-31" },
    ]);
  });
});
