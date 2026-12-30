// @vitest-environment node
import { describe, expect, it } from "vitest";

import { entitlementOf } from "../test/entitlements.ts";
import { averageWorkingDays } from "./average-working-day.ts";
import type { CarryOver } from "./carry-overs.ts";
import { madeUpText, sumText } from "./entitlement-text.ts";
import { allowanceLineOf } from "./allowance-strip.ts";
import { noCarryOver } from "./policies.ts";
import type { YearlyAddition } from "./yearly-additions.ts";

// Yearly additions (ADR 0124): part of the Allowance, so whatever cuts it cuts
// them.

const year = (of: number) => ({ start: `${of}-01-01`, end: `${of}-12-31` });
const inEstonia = (made: readonly YearlyAddition[], country = "EE") => ({
  country,
  made,
});
const addition = (given: Partial<YearlyAddition> = {}): YearlyAddition => ({
  id: "one",
  typeId: "annual",
  country: "EE",
  days: 5,
  firstYearStart: "2026-01-01",
  lastYearStart: null,
  reason: "Extra days by law",
  amountSetAt: "2026-03-02T10:00:00.000Z",
  ...given,
});
const veteran = {
  allowance: 20,
  bounds: year(2026),
  employment: { startDate: "2020-03-01" },
  yearlyAdditions: inEstonia([addition()]),
};

describe("A Yearly addition", () => {
  it("joins the Allowance, told apart from it", () => {
    expect(entitlementOf(veteran)).toEqual({
      allowance: 20,
      days: 25,
      yearlyAdditions: [{ id: "one", days: 5, reason: "Extra days by law" }],
    });
  });

  it("counts from its first Leave year to its last, whole ones both", () => {
    const made = addition({ lastYearStart: "2027-01-01" });
    const daysIn = (of: number, one = made) =>
      entitlementOf({
        ...veteran,
        bounds: year(of),
        yearlyAdditions: inEstonia([one]),
      }).days;
    expect([2025, 2026, 2027, 2028].map((of) => daysIn(of))).toEqual([
      20, 25, 25, 20,
    ]);
    expect(daysIn(2060, addition())).toBe(25);
  });

  it("counts as it was in a Leave year that had ended when it was changed, and as it is in the rest", () => {
    const was = {
      days: 5,
      reason: "Extra days by law",
      amountSetAt: "2024-03-02T10:00:00.000Z",
      firstYearStart: "2024-01-01",
      lastYearStart: null,
      stopped: false,
    };
    const changed = addition({
      days: 1,
      reason: "Less by now",
      firstYearStart: "2025-01-01",
      before: [
        { ...was, changedOn: "2026-06-15" },
        // Changed again the same year, and stopped the next.
        { ...was, days: 9, changedOn: "2026-09-01" },
        { ...was, days: 2, changedOn: "2027-01-01" },
        { ...was, stopped: true, changedOn: "2028-04-01" },
      ],
    });
    const daysIn = (of: number) =>
      entitlementOf({
        ...veteran,
        bounds: year(of),
        yearlyAdditions: inEstonia([changed]),
      }).days;
    expect([2023, 2024, 2025].map(daysIn)).toEqual([20, 25, 25]);
    expect([2026, 2027, 2028].map(daysIn)).toEqual([22, 20, 21]);
  });

  it("counts in no Leave year once stopped", () => {
    const yearlyAdditions = inEstonia([addition({ stopped: true })]);
    expect(entitlementOf({ ...veteran, yearlyAdditions }).days).toBe(20);
  });

  it("follows a Leave year whose start moves", () => {
    const made = addition({ lastYearStart: "2027-01-01" });
    const daysIn = (start: string, end: string) =>
      entitlementOf({
        ...veteran,
        bounds: { start, end },
        yearlyAdditions: inEstonia([made]),
      }).days;
    expect(daysIn("2024-04-01", "2025-03-31")).toBe(20);
    expect(daysIn("2025-04-01", "2026-03-31")).toBe(25);
    expect(daysIn("2026-04-01", "2027-03-31")).toBe(25);
    expect(daysIn("2027-04-01", "2028-03-31")).toBe(20);
  });

  it("counts only in its Country, and again on the way back", () => {
    const daysIn = (country: string) =>
      entitlementOf({
        ...veteran,
        yearlyAdditions: inEstonia([addition()], country),
      }).days;
    expect([daysIn("EE"), daysIn("LV"), daysIn("EE")]).toEqual([25, 20, 25]);
  });

  it("adds up with others, and counts on its own with no Allowance", () => {
    expect(
      entitlementOf({
        ...veteran,
        allowance: 0,
        yearlyAdditions: inEstonia([
          addition({ days: 3 }),
          addition({ id: "two", days: 1.5 }),
        ]),
      }),
    ).toMatchObject({ allowance: 0, days: 4.5 });
  });

  it("is on top of the Step reached", () => {
    expect(
      entitlementOf({
        ...veteran,
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 60, allowance: 22 }],
        },
      }),
    ).toMatchObject({ allowance: 22, days: 27 });
  });

  it("is cut with the Allowance for joiners and leavers, and rounded up once with it", () => {
    // 2 July to 31 December is 183 of 365 days: 25 × 183/365 = 12.53.
    expect(
      entitlementOf({ ...veteran, employment: { startDate: "2026-07-02" } }),
    ).toMatchObject({ allowance: 20, days: 13, proRated: { days: 183 } });
    // To 30 June is 181: 25 × 181/365 = 12.4.
    const leaver = {
      ...veteran,
      employment: { startDate: "2020-03-01", leavingDate: "2026-06-30" },
    };
    expect(entitlementOf(leaver).days).toBe(12.5);
  });

  it("is given whole in a whole first or last Leave year", () => {
    expect(
      entitlementOf({
        ...veteran,
        wholeFirstYear: true,
        employment: { startDate: "2026-07-02" },
      }).days,
    ).toBe(25);
    expect(
      entitlementOf({
        ...veteran,
        wholeLastYearFrom: "first",
        employment: { startDate: "2020-03-01", leavingDate: "2026-06-30" },
      }).days,
    ).toBe(25);
  });

  it("is pro-rated by Working pattern", () => {
    const day = 480;
    expect(
      entitlementOf({
        ...veteran,
        proRateBy: {
          fullTimeWeek: { days: 5, minutes: 5 * day },
          patterns: [
            {
              id: "three",
              from: "2020-03-01",
              weeks: 1,
              minutes: [day, day, day, 0, 0, 0, 0],
            },
          ],
        },
      }).days,
    ).toBe(15);
  });

  it("is earned by Accrual", () => {
    const { shares } = entitlementOf({
      ...veteran,
      allowance: 19,
      accrual: "monthly",
      use: { days: [], today: "2026-02-10" },
    });
    expect(shares).toHaveLength(12);
    expect(shares![0]).toEqual({ on: "2026-01-31", amount: 2 });
  });

  it("is held back by a Waiting period, and lost with the Allowance on leaving within one", () => {
    const waiting = {
      ...veteran,
      waitingPeriod: {
        length: 6,
        unit: "months" as const,
        variant: "creditedAtEnd" as const,
      },
    };
    expect(
      entitlementOf({
        ...waiting,
        employment: { startDate: "2026-01-01" },
        use: { days: [], today: "2026-02-10" },
      }).shares,
    ).toEqual([{ on: "2026-07-01", amount: 25 }]);
    expect(
      entitlementOf({
        ...waiting,
        employment: { startDate: "2026-01-01", leavingDate: "2026-03-31" },
      }).days,
    ).toBe(0);
  });

  it("converts as an Adjustment does into the Type's unit", () => {
    const averageOn = averageWorkingDays([], 450, 5);
    const made = inEstonia([addition()]);
    expect(
      entitlementOf({
        ...veteran,
        allowance: 9_000,
        unit: "hours",
        averageOn,
        yearlyAdditions: made,
      }),
    ).toMatchObject({ days: 11_250, yearlyAdditions: [{ days: 2_250 }] });
    expect(
      entitlementOf({
        ...veteran,
        allowance: 28,
        unit: "calendarDays",
        averageOn,
        yearlyAdditions: made,
      }).days,
    ).toBe(35);
    expect(
      entitlementOf({
        ...veteran,
        averageOn,
        yearlyAdditions: inEstonia([addition({ unit: "hours", days: 900 })]),
      }).days,
    ).toBe(22);
  });

  it("in a closed Leave year is as the Carry-over out of it stored, and none where it stored none", () => {
    const closing: CarryOver = {
      id: "closed",
      typeId: "annual",
      yearFirstDay: "2026-01-01",
      yearLastDay: "2026-12-31",
      anchor: "2027-01-01",
      rule: noCarryOver,
      allowance: 20,
      leftOver: 22,
      days: 0,
    };
    expect(entitlementOf({ ...veteran, carryOvers: [closing] })).toEqual({
      allowance: 20,
      days: 20,
    });
    const kept = [{ id: "gone", days: 2, reason: "As it was" }];
    expect(
      entitlementOf({
        ...veteran,
        carryOvers: [{ ...closing, yearlyAdditions: kept }],
      }),
    ).toEqual({ allowance: 20, days: 22, yearlyAdditions: kept });
  });
});

describe("How an Entitlement with a Yearly addition is made up", () => {
  const two = inEstonia([
    addition(),
    addition({ id: "two", days: 1, reason: "By contract" }),
  ]);

  it("gives the Policy's Allowance and each one, with its reason, apart", () => {
    const entitlement = entitlementOf({ ...veteran, yearlyAdditions: two });
    expect(madeUpText("Annual leave", entitlement, "days")).toEqual([
      "The Policy gives 20 days of Annual leave a Leave year.",
      "A Yearly addition gives 5 days more: “Extra days by law”.",
      "A Yearly addition gives 1 day more: “By contract”.",
    ]);
    expect(sumText(entitlement, "days")).toBe("20 +5 yearly +1 yearly");
    expect(allowanceLineOf(entitlement, "days")).toBe(
      "20 days full-time, + 5 days Extra days by law, + 1 day By contract",
    );
  });

  it("then says what cuts them all, though the Policy gives none", () => {
    const entitlement = entitlementOf({
      ...veteran,
      allowance: 0,
      yearlyAdditions: two,
      employment: { startDate: "2026-07-02" },
    });
    expect(madeUpText("Study leave", entitlement, "days")).toEqual([
      "The Policy gives no Study leave a Leave year.",
      "A Yearly addition gives 5 days more: “Extra days by law”.",
      "A Yearly addition gives 1 day more: “By contract”.",
      expect.stringContaining("it’s pro-rated to 3.5 days"),
    ]);
    expect(sumText(entitlement, "days")).toBe(
      "0 +5 yearly +1 yearly → 3.5 pro-rated",
    );
  });
});
