// @vitest-environment node
import { describe, expect, it } from "vitest";

import { balancesOf, entitlementOf } from "./balances.ts";
import { madeUpText } from "./entitlement-text.ts";
import { previewedYearsOf } from "./leave-year-preview.ts";
import { noCarryOver } from "./policies.ts";

// A Type that gives joiners the whole first Leave year, as Sweden's 25 days
// are: only the cut at the Start date goes.

const year = { start: "2026-01-01", end: "2026-12-31" };
/** Sweden's 25 days, the whole of them for a joiner. */
const sweden = { allowance: 25, wholeFirstYear: true, bounds: year };
const mayStart = { startDate: "2026-05-04" };

/** Mon to Wed at 8h, from `from`. */
const threeDays = (from: string) => ({
  id: `three-${from}`,
  from,
  weeks: 1,
  minutes: [480, 480, 480, 0, 0, 0, 0],
});
const fullTimeWeek = { days: 5, minutes: 2400 };

describe("The whole first Leave year for a joiner", () => {
  it("is the whole Allowance for someone who starts in May, saying why", () => {
    const entitlement = entitlementOf({ ...sweden, employment: mayStart });

    expect(entitlement).toEqual({
      allowance: 25,
      days: 25,
      wholeFrom: "2026-05-04",
    });
    expect(madeUpText("Annual leave", entitlement, "days")).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "The Policy gives joiners the whole first Leave year, so the Start date, 4 May 2026, doesn’t cut it down.",
    ]);
  });

  it("says nothing of a year they're employed all of, and gives none before the Start date's", () => {
    expect(
      entitlementOf({ ...sweden, employment: { startDate: "2020-01-06" } }),
    ).toEqual({ allowance: 25, days: 25 });
    expect(
      entitlementOf({ ...sweden, employment: { startDate: "2027-02-01" } })
        .days,
    ).toBe(0);
  });

  it("is still cut by a Leaving date, from the year's start", () => {
    const entitlement = entitlementOf({
      ...sweden,
      employment: { ...mayStart, leavingDate: "2026-09-30" },
    });

    // 1 January to 30 September is 273 days: 25 × 273/365 = 18.7.
    expect(entitlement).toMatchObject({
      days: 19,
      proRated: { to: "2026-09-30", days: 273, of: 365 },
    });
    expect(madeUpText("Annual leave", entitlement, "days")).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "The Policy gives joiners the whole first Leave year, so the Start date, 4 May 2026, doesn’t cut it down.",
      "The Leaving date, 30 Sep 2026, leaves 273 of the Leave year’s 365 days, so it’s pro-rated to 19 days, rounded up to the nearest half day.",
    ]);
  });

  it("is still cut by a Waiting period in which nothing is earned", () => {
    const waiting = {
      employment: mayStart,
      waitingPeriod: {
        length: 2,
        unit: "months",
        variant: "nothingUntilEnd",
      },
    } as const;

    const entitlement = entitlementOf({ ...sweden, ...waiting });
    expect(entitlement).toEqual(
      entitlementOf({ ...sweden, wholeFirstYear: false, ...waiting }),
    );
    // 4 July to 31 December is 181 days: 25 × 181/365 = 12.4.
    expect(entitlement.days).toBe(12.5);
  });

  it("lands whole after a Waiting period credited when it ends", () => {
    expect(
      entitlementOf({
        ...sweden,
        employment: mayStart,
        waitingPeriod: { length: 2, unit: "months", variant: "creditedAtEnd" },
      }),
    ).toMatchObject({
      days: 25,
      shares: [{ on: "2026-07-04", amount: 25 }],
    });
  });

  it("is still cut by a Leave year that moved, the Start date inside it or not", () => {
    // 1 October to 31 December, cut from the twelve months to it.
    const moved = {
      ...sweden,
      bounds: { start: "2026-10-01", end: "2026-12-31" },
      cutFrom: year,
    };
    const from = { day: "2026-10-01", reason: "cutDown" };
    // 92 days: 25 × 92/365 = 6.3.
    expect(
      entitlementOf({ ...moved, employment: { startDate: "2026-11-02" } }),
    ).toEqual({
      allowance: 25,
      days: 6.5,
      wholeFrom: "2026-11-02",
      proRated: { from, days: 92, of: 365 },
    });
    expect(
      entitlementOf({ ...moved, employment: { startDate: "2020-01-06" } }),
    ).toEqual({
      allowance: 25,
      days: 6.5,
      proRated: { from, days: 92, of: 365 },
    });
  });

  it("is still pro-rated by Working pattern, the one they start on counting from the year's start", () => {
    // Three days of five all their year: 15 of 25, never more for the months
    // before a pattern was in force.
    expect(
      entitlementOf({
        ...sweden,
        employment: mayStart,
        proRateBy: { patterns: [threeDays("2026-05-04")], fullTimeWeek },
      }),
    ).toMatchObject({
      days: 15,
      proRated: {
        days: 365,
        ratio: 0.6,
        periods: [{ from: "2026-01-01", to: "2026-12-31", days: 365 }],
      },
    });
  });

  it("counts a Floating Holiday only while employed, and says so", () => {
    const entitlement = entitlementOf({
      ...sweden,
      employment: mayStart,
      held: {
        worker: { country: "SE", region: null },
        countryYears: [],
        workingWeek: [1, 2, 3, 4, 5],
      },
    });
    expect(madeUpText("Annual leave", entitlement, "days").at(-1)).toBe(
      "Holidays float, but none falls on a Working day while employed this Leave year.",
    );
  });

  it("is read from a Type's settings, and unset is a share as before", () => {
    const balance = (wholeFirstYear?: boolean) =>
      balancesOf({
        leaveYear: { year: 2026, bounds: year },
        types: [
          {
            type: { id: "annual", name: "Annual leave", family: "leave" },
            settings: {
              approval: true,
              backdating: "none",
              counting: {
                per: "leaveYear",
                allowance: 25,
                carryOver: noCarryOver,
                ...(wholeFirstYear !== undefined && { wholeFirstYear }),
              },
            },
          },
        ],
        ...mayStart,
        days: [],
        today: "2026-06-15",
      })[0]!.left;

    expect(balance(true)).toBe(25);
    // 4 May to 31 December is 242 days: 25 × 242/365 = 16.6.
    expect(balance()).toBe(17);
    expect(balance(false)).toBe(17);
  });

  it("is said in the Leave year dialog's preview", () => {
    expect(
      previewedYearsOf({
        leaveYear: { month: 1, day: 1 },
        startDate: "2026-05-04",
        counting: {
          per: "leaveYear",
          allowance: 25,
          carryOver: noCarryOver,
          wholeFirstYear: true,
        },
      })[0],
    ).toMatchObject({
      amount: "25 days",
      why: "a part year, given whole",
    });
  });
});

describe("A closed Leave year", () => {
  const closing = (wholeFirstYear?: true) => ({
    id: "one",
    typeId: "annual",
    yearFirstDay: year.start,
    yearLastDay: year.end,
    anchor: "2027-01-01",
    rule: noCarryOver,
    allowance: 25,
    leftOver: 0,
    days: 0,
    ...(wholeFirstYear && { wholeFirstYear }),
  });

  it("goes by what its Carry-over stored, whatever the Policy says now", () => {
    expect(
      entitlementOf({
        ...sweden,
        wholeFirstYear: false,
        employment: mayStart,
        carryOvers: [closing(true)],
      }).days,
    ).toBe(25);
    expect(
      entitlementOf({
        ...sweden,
        employment: mayStart,
        carryOvers: [closing()],
      }).days,
    ).toBe(17);
  });
});
