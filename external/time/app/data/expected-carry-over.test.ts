// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { leaveYearHolding } from "../lib/leave-year.ts";
import {
  doesNotCount,
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
  unlimited,
} from "../lib/policies.ts";
import { leaveYearPolicies, today } from "../test/leave-year-policies.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { leaveYearFigures } from "./leave-year-figures.server.ts";
import { createTimeOffData } from "./time-off.server.ts";

// What this Leave year is expected to carry into the next (ADR 0125), read
// from the database, against the Carry-over its end then fixes.

const { db, owner, received, annual, typeNamed, policyAt, set } =
  await leaveYearPolicies({ startDate: "2019-03-04", allowance: 20 });

const approver = createTimeOffData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);
const nextYear = {
  accrual: "monthly",
  canBeTaken: "nextYear",
  carryOver: { ...noCarryOver, tiers: [{ cap: unlimited, expiryMonths: 12 }] },
} satisfies Partial<PerLeaveYear>;
const uncounted: TypeSettings = {
  approval: false,
  backdating: "unlimited",
  counting: doesNotCount,
};

/** Their Balance of 2027, the only Leave year asked for. */
const in2027 = async (workerId: string, typeId: string, on: string) => {
  const figures = await leaveYearFigures(db, [workerId], {
    today: on,
    years: ({ leaveYears }) => [leaveYearHolding(leaveYears, "2027-07-01")],
  });
  return figures
    .get(workerId)!
    .years[0]!.balances.find(({ type }) => type.id === typeId)!;
};

describe("next Leave year's Balance, asked for alone", () => {
  it("counts this one's Time off, and is what the Carry-over then fixes", async () => {
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );
    const typeId = await typeNamed("Next-year leave");
    const unpaid = await typeNamed("Unpaid leave");
    const sick = await typeNamed("Sick leave");
    const belgium = await policyAt("BE");
    await set(belgium, unpaid, uncounted);
    await set(belgium, sick, uncounted);
    await set(
      belgium,
      typeId,
      annual({
        ...nextYear,
        pausedBy: [unpaid],
        carryOver: {
          ...nextYear.carryOver,
          protectedBy: [{ typeId: sick, expiryMonths: 18 }],
        },
      }),
    );
    const { id: workerId } = await received("BE");
    const add = async (of: string, firstDay: string, lastDay: string) => {
      const added = await approver.addTimeOff(
        {
          workerId,
          typeId: of,
          firstDay,
          lastDay,
          startsAfternoon: false,
          endsMorning: false,
        },
        today,
      );
      if (!added.ok) throw new Error(JSON.stringify(added));
    };
    expect((await in2027(workerId, typeId, today)).left).toBe(20);

    // Early, Monday to Wednesday; unpaid all April; ill for two days.
    await add(typeId, "2026-06-08", "2026-06-10");
    await add(unpaid, "2026-04-01", "2026-04-30");
    await add(sick, "2026-03-02", "2026-03-03");

    // 30 of 365 days paused: 20 − 1.64 = 18.36, up to 18.5, less 3.
    const expected = await in2027(workerId, typeId, today);
    expect(expected.left).toBe(15.5);
    const [before] = expected.entitlement.carryOvers!;
    expect(before).toMatchObject({ expected: true, days: 15.5 });
    // Nothing was carried into it to protect, and its own isn't (ADR 0125).
    expect(before).not.toHaveProperty("parts");

    await makeCarryOvers(db, "2027-01-01");
    const fixed = await in2027(workerId, typeId, "2027-01-01");
    expect(fixed.left).toBe(15.5);
    expect(fixed.entitlement.carryOvers).toHaveLength(1);
    const [made] = fixed.entitlement.carryOvers!;
    expect(made).not.toHaveProperty("expected");
    expect(made).toMatchObject({
      days: before!.days,
      leftOver: before!.leftOver,
      parts: [{ covered: 2, days: 0, protectorTypeId: sick }],
    });
  });
});
