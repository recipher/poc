// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  allForAYear,
  balanceOf,
  carriedFrom2027,
  leave,
} from "../test/taken-next-year.ts";
import type { StandingDay } from "./balances.ts";
import type { CarryOver } from "./carry-overs.ts";
import { type Leaves, leavesOf } from "./leaves.ts";
import { leavesTableOf } from "./leaves-text.ts";
import { unlimited } from "./policies.ts";

// What the next Leave year is expected to have carried into it, where this
// one's leave can be taken only from it (ADR 0125).

describe("the next Leave year's Balance", () => {
  const next = { in: "2028-07-03" };

  it("has all this one will have earned from its first day, marked as expected", () => {
    for (const on of ["2027-01-01", "2027-05-10", "2027-12-31"]) {
      const balance = balanceOf({ ...next, on });
      expect(balance.left).toBe(20);
      expect(balance.entitlement.carryOvers).toMatchObject([
        { expected: true, days: 20, yearLastDay: "2027-12-31" },
      ]);
      expect(balance.entitlement.uses).toMatchObject([
        { expiryDate: "2028-12-31", unused: 20 },
      ]);
      expect(balance.noneYet).toBeUndefined();
    }
  });

  it("is less this one's early leave, and what it has booked itself", () => {
    const balance = balanceOf({
      ...next,
      on: "2027-08-01",
      days: [...leave("2027-06-07", 5), ...leave("2028-07-03", 10)],
    });
    expect(balance.entitlement.days).toBe(15);
    expect(balance.left).toBe(5);
  });

  it("is only what a joiner earns, with this one's Adjustments", () => {
    expect(
      balanceOf({
        ...next,
        on: "2027-08-01",
        startDate: "2027-07-01",
        adjustments: [
          {
            id: "a",
            typeId: "annual",
            days: 2,
            reason: "Untaken before",
            leaveYearStart: "2027-01-01",
            madeAt: "2027-07-04T09:00:00Z",
            madeBy: { name: "Alice" },
          },
        ],
      }).left,
      // 184 of 365 days: 10.08, up to 10.5.
    ).toBe(12.5);
  });

  it("leaves out days carried into this one that lapse as it ends, however long before", () => {
    expect(
      balanceOf({
        in: "2029-07-02",
        on: "2028-02-01",
        carryOvers: [carriedFrom2027(8)],
      }).left,
    ).toBe(20);
  });

  it("has those that outlast it with their own date, of which the rule protects none", () => {
    const outlasting: CarryOver = {
      ...carriedFrom2027(8),
      rule: {
        ...allForAYear,
        tiers: [{ cap: unlimited, expiryMonths: 24 }],
      },
    };
    const balance = balanceOf({
      in: "2029-07-02",
      on: "2028-02-01",
      carryOvers: [outlasting],
      counting: {
        carryOver: {
          ...allForAYear,
          protectedBy: [{ typeId: "sick", expiryMonths: 18 }],
        },
      },
      days: leave("2028-01-10", 3).map((day) => ({ ...day, typeId: "sick" })),
    });
    expect(balance.left).toBe(28);
    expect(balance.entitlement.carryOvers).toMatchObject([
      {
        expected: true,
        days: 20,
        parts: [{ days: 8, passing: true, useBy: "2029-12-31" }],
      },
    ]);
  });

  it("is expected to have nothing where they leave before it", () => {
    for (const leavingDate of ["2027-09-30", "2027-12-31"]) {
      const balance = balanceOf({ ...next, on: "2027-05-10", leavingDate });
      expect(balance.left).toBe(0);
      expect(balance.entitlement.carryOvers).toBeUndefined();
    }
    expect(
      balanceOf({ ...next, on: "2027-05-10", leavingDate: "2028-01-01" }).left,
    ).toBe(20);
  });

  it("says from when there's any, for one who starts in it", () => {
    const balance = balanceOf({
      ...next,
      on: "2027-05-10",
      startDate: "2028-03-01",
    });
    expect(balance.left).toBe(0);
    expect(balance.noneYet).toMatchObject({ from: "2029-01-01" });
  });

  it("has the fixed Carry-over instead once there is one, never both", () => {
    for (const on of ["2027-12-31", "2028-01-01"]) {
      const balance = balanceOf({
        ...next,
        on,
        carryOvers: [carriedFrom2027(18)],
      });
      expect(balance.left).toBe(18);
      expect(balance.entitlement.carryOvers).toHaveLength(1);
      expect(balance.entitlement.carryOvers![0]).not.toHaveProperty("expected");
    }
  });

  it("follows a Leave year cut short by a moved start, and counts in hours", () => {
    const balance = balanceOf({
      on: "2028-02-10",
      in: "2028-04-01",
      yearStarts: { day: 1, month: 4 },
      carryOvers: [carriedFrom2027(20)],
    });
    // 91 of 366 days: 20 × 91/366 = 4.97, up to 5, beside 2027's 20, which
    // last to 31 December.
    expect(balance.entitlement.carryOvers).toMatchObject([
      { days: 5, parts: [{ days: 20, passing: true, useBy: "2028-12-31" }] },
    ]);

    const hours = balanceOf({
      ...next,
      on: "2027-05-10",
      counting: { unit: "hours", allowance: 9600 },
      days: leave("2027-03-01", 1),
    });
    expect(hours.left).toBe(9120);
  });

  it("stays as it was for a Type taken as it's earned, or given upfront", () => {
    for (const counting of [
      { canBeTaken: undefined },
      { canBeTaken: "asEarned" },
      { accrual: "upfront" },
    ]) {
      const balance = balanceOf({ ...next, on: "2027-05-10", counting });
      expect(balance.left).toBe(20);
      expect(balance.entitlement.carryOvers).toBeUndefined();
    }
  });
});

describe("a Leave year after the next", () => {
  it("says from when what it has can be known, and expects nothing", () => {
    const balance = balanceOf({ on: "2027-05-10", in: "2029-07-02" });
    expect(balance.notKnownUntil).toBe("2028-01-01");
    expect(balance.entitlement.carryOvers).toBeUndefined();
    expect(
      balanceOf({ on: "2027-05-10", in: "2028-07-03" }).notKnownUntil,
    ).toBeUndefined();
  });

  it("has none yet for one who starts in it, which is known: a request goes beyond it", () => {
    const balance = balanceOf({
      on: "2027-05-10",
      in: "2029-07-02",
      startDate: "2029-03-01",
    });
    expect(balance.noneYet).toMatchObject({ from: "2030-01-01" });
    expect(balance).not.toHaveProperty("notKnownUntil");
    const leaves = leavesOf([balance], "annual", leave("2029-07-02", 2));
    expect(leavesTableOf("Annual leave", leaves).rows).toMatchObject([
      { has: "None yet", leaves: "2 days over", over: true },
    ]);
  });
});

describe("asking for leave in a later Leave year", () => {
  const asked = (from: string, days: number) =>
    leavesOf(
      ["2027-07-01", "2028-07-01", "2029-07-01"].map((held) =>
        balanceOf({ on: "2027-11-15", in: held }),
      ),
      "annual",
      leave(from, days),
    );
  const awaiting = (from: string, days: number) =>
    leavesOf(
      ["2027-07-01", "2028-07-01", "2029-07-01"].map((held) =>
        balanceOf({
          on: "2027-11-15",
          in: held,
          days: leave(from, days).map((day) => ({
            ...day,
            state: "requested" as const,
          })),
        }),
      ),
      "annual",
      leave(from, days),
      { awaiting: true },
    );

  it("goes beyond it only past what's expected, asked for or decided", () => {
    for (const leaves of [asked, awaiting]) {
      const [within] = leaves("2028-07-03", 20);
      expect(within).toMatchObject({
        left: 0,
        more: 0,
        expected: { days: 20, leftIn: { end: "2027-12-31" } },
      });
      expect(within).not.toHaveProperty("beforeEarned");

      const [beyond] = leaves("2028-07-03", 22);
      expect(beyond).toMatchObject({ more: 2, beforeEarned: { more: 2 } });
    }
  });

  it("takes what it uses early of this one off the next's, across the two", () => {
    for (const leaves of [asked, awaiting]) {
      // 3 days in December, 18 in January, of 20 earned.
      const [early, next] = leaves("2027-12-29", 21);
      expect(early).toMatchObject({ more: 3 });
      expect(next).toMatchObject({ left: -1, more: 1, expected: { days: 17 } });
    }
  });

  // Suriname's and Uruguay's rule: a deficit carries (12 days earned in 2027).
  it("takes what it uses early past what's expected off the next's too, where a deficit carries", () => {
    const held = ["2027-12-01", "2028-01-03"];
    const deficit = {
      allowance: 12,
      carryOver: { ...allForAYear, deficitCarries: true },
    };
    const balances = (days: StandingDay[], counting: object) =>
      held.map((on) => balanceOf({ on: "2027-11-15", in: on, days, counting }));
    const bothWays = (
      taken: StandingDay[],
      request: StandingDay[],
      counting: object,
    ) => {
      const asked = leavesOf(balances(taken, counting), "annual", request);
      const waiting = leavesOf(
        balances([...taken, ...request], counting),
        "annual",
        request,
        { awaiting: true },
      );
      const said = ({ left, more, expected }: Leaves) => ({
        left,
        more,
        expected: expected?.days,
      });
      expect(asked.map(said)).toEqual(waiting.map(said));
      return said(asked[1]!);
    };
    const across = (early: number) => [
      ...leave("2027-12-01", early),
      ...leave("2028-01-03", 2),
    ];
    expect(bothWays([], across(14), deficit)).toEqual({
      left: -4,
      more: 2,
      expected: -2,
    });
    // All of it taken already, and more than all of it.
    for (const [days, expected] of [
      [12, -14],
      [14, -16],
    ] as const) {
      expect(
        bothWays(leave("2027-08-02", days), across(14), deficit),
      ).toMatchObject({ expected });
    }
    // With some of the next's booked already.
    expect(bothWays(leave("2028-06-01", 3), across(14), deficit)).toMatchObject(
      { left: -7, expected: -2 },
    );
    // Written off, it stops at nothing, and all of it is said the same way.
    for (const early of [12, 14]) {
      expect(bothWays([], across(early), { allowance: 12 })).toEqual({
        left: -2,
        more: 2,
        expected: 0,
      });
    }
  });

  it("goes beyond nothing in the one after, whose figure nobody can know", () => {
    for (const leaves of [asked, awaiting]) {
      const [far] = leaves("2029-07-02", 5);
      expect(far).toMatchObject({ more: 0, notKnownUntil: "2028-01-01" });
      expect(far).not.toHaveProperty("beforeEarned");
    }
  });
});
