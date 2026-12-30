// @vitest-environment node
import { describe, expect, it } from "vitest";

import { entitlementOf } from "../test/entitlements.ts";
import { madeUpText, sumText } from "./entitlement-text.ts";
import { previewedYearsOf } from "./leave-year-preview.ts";
import { type CarryOverRule, noCarryOver } from "./policies.ts";
import { proRatedRule } from "./pro-rated-rule.ts";
import { waitingPeriodNoteOf } from "./waiting-period-note.ts";

const year = { start: "2026-01-01", end: "2026-12-31" };
const nextYear = { start: "2027-01-01", end: "2027-12-31" };
const byMonth = { amount: 2, most: 20 };
const portugal = { allowance: 22, firstYearByMonth: byMonth, bounds: year };
const fullTimeWeek = { days: 5, minutes: 2400 };
const threeDays = (from: string) => ({
  id: `three-${from}`,
  from,
  weeks: 1,
  minutes: [480, 480, 480, 0, 0, 0, 0],
});
const starting = (startDate: string, leavingDate?: string) =>
  entitlementOf({
    ...portugal,
    employment: { startDate, ...(leavingDate && { leavingDate }) },
  });

describe("An amount for each full month of a joiner's first Leave year", () => {
  it.each([
    ["2026-01-01", 20],
    ["2026-03-01", 20],
    ["2026-04-01", 18],
    ["2026-07-01", 12],
    ["2026-07-15", 10],
    ["2026-12-01", 2],
    ["2026-12-02", 0],
  ])("gives someone who starts on %s %d days", (startDate, days) => {
    expect(starting(startDate).days).toBe(days);
  });

  it("counts from a day some months don't have to their last day", () => {
    // 31 August's months begin on 31 Aug, 30 Sep, 31 Oct, 30 Nov and 31 Dec.
    expect(starting("2026-08-31").days).toBe(8);
    expect(starting("2026-08-31", "2026-09-29").days).toBe(2);
    expect(starting("2026-08-31", "2026-09-28").days).toBe(0);
  });

  it("counts to a Leaving date in it", () => {
    expect(starting("2026-02-01", "2026-09-30").days).toBe(16);
    expect(starting("2026-02-01", "2026-09-29").days).toBe(14);
    expect(starting("2026-01-01", "2026-06-30").days).toBe(12);
  });

  it("leaves every later Leave year as it was", () => {
    const later = (firstYearByMonth?: typeof byMonth) =>
      ["2026-07-01", "2020-01-06"].map((startDate) =>
        entitlementOf({
          allowance: 22,
          firstYearByMonth,
          bounds: nextYear,
          employment: { startDate, leavingDate: "2027-06-30" },
        }),
      );
    expect(later(byMonth)).toEqual(later());
    expect(
      entitlementOf({
        ...portugal,
        bounds: nextYear,
        employment: { startDate: "2026-07-01" },
      }),
    ).toEqual({ allowance: 22, days: 22 });
  });

  it("says how it's made up", () => {
    expect(madeUpText("Annual leave", starting("2026-07-01"), "days")).toEqual([
      "The Policy gives 22 days of Annual leave a Leave year.",
      "In their first Leave year, the Policy gives joiners 2 days for each of 6 full months from the Start date, 1 Jul 2026, so it comes to 12 days.",
    ]);
    expect(madeUpText("Annual leave", starting("2026-01-01"), "days")[1]).toBe(
      "In their first Leave year, the Policy gives joiners 2 days for each of 12 full months, up to 20 days, so it comes to 20 days.",
    );
    expect(
      madeUpText("Annual leave", starting("2026-12-01"), "days")[1],
    ).toMatch(/2 days for 1 full month from the Start date/);
    expect(
      madeUpText("Annual leave", starting("2026-12-02"), "days")[1],
    ).toMatch(/2 days for each full month.* there’s no full month/);
    expect(
      madeUpText(
        "Annual leave",
        starting("2026-02-01", "2026-09-30"),
        "days",
      )[1],
    ).toMatch(/8 full months from .* to the Leaving date, 30 Sep 2026,/);
    expect(sumText(starting("2026-07-01"), "days")).toBe(
      "22 → 12 for 6 full months",
    );
  });

  it("doesn't put down to the months, in a sum, what something else cut too", () => {
    const joining = (more: Partial<Parameters<typeof entitlementOf>[0]>) =>
      sumText(
        entitlementOf({
          ...portugal,
          employment: { startDate: "2026-07-01" },
          ...more,
        }),
        "days",
      );
    expect(
      joining({
        proRateBy: { patterns: [threeDays("2026-07-01")], fullTimeWeek },
      }),
    ).toBe("22 → 7.5 pro-rated");
    expect(
      joining({
        employment: { startDate: "2026-07-01", leavingDate: "2026-10-31" },
        waitingPeriod: { length: 6, unit: "months", variant: "creditedAtEnd" },
      }),
    ).toBe("22 → 0 pro-rated");
  });

  it("runs past a Leaving date where leavers get the whole last Leave year", () => {
    expect(
      entitlementOf({
        ...portugal,
        wholeLastYearFrom: "first",
        employment: { startDate: "2026-05-01", leavingDate: "2026-08-31" },
      }).days,
    ).toBe(16);
  });

  it("is cut by Working pattern once, over the days employed", () => {
    const partTime = entitlementOf({
      ...portugal,
      employment: { startDate: "2026-07-01" },
      proRateBy: { patterns: [threeDays("2026-07-01")], fullTimeWeek },
    });
    // 12 × 3/5 = 7.2.
    expect(partTime.days).toBe(7.5);
    expect(madeUpText("Annual leave", partTime, "days")[1]).toBe(
      "In their first Leave year, the Policy gives joiners 2 days for each of 6 full months from the Start date, 1 Jul 2026. Pro-rated by Working pattern against the Full-time week, at 60% from the Start date, 1 Jul 2026, it comes to 7.5 days, rounded up to the nearest half day.",
    );
  });

  it("has a Yearly addition cut to a share by the day beside it", () => {
    const entitlement = entitlementOf({
      ...portugal,
      employment: { startDate: "2026-07-01" },
      yearlyAdditions: {
        country: "PT",
        made: [
          {
            id: "one",
            typeId: "annual",
            country: "PT",
            days: 4,
            reason: "Age",
            firstYearStart: "2026-01-01",
            lastYearStart: null,
            amountSetAt: "2026-01-01T00:00:00Z",
          },
        ],
      },
    });
    // 184 of 365 days: 12 + 4 × 184/365 = 14.02.
    expect(entitlement).toMatchObject({ allowance: 22, days: 14.5 });
    expect(madeUpText("Annual leave", entitlement, "days").join(" ")).toContain(
      "Yearly additions are cut to 184 of the Leave year’s 365 days",
    );
  });

  it("counts from the end of a Waiting period that earns nothing, and lands at the end of one that's credited", () => {
    const waiting = (variant: "nothingUntilEnd" | "creditedAtEnd") =>
      entitlementOf({
        ...portugal,
        employment: { startDate: "2026-03-01" },
        waitingPeriod: { length: 6, unit: "months", variant },
        use: { days: [], today: "2026-06-15" },
      });
    expect(waiting("nothingUntilEnd").days).toBe(8);
    expect(waiting("creditedAtEnd")).toMatchObject({
      days: 20,
      shares: [{ on: "2026-09-01", amount: 20 }],
    });
  });

  it("adds an Adjustment whole", () => {
    expect(
      entitlementOf({
        ...portugal,
        employment: { startDate: "2026-07-01" },
        adjustments: [
          {
            id: "a",
            typeId: "annual",
            days: 1,
            reason: "Moving",
            leaveYearStart: year.start,
            madeAt: "2026-07-02T09:00:00Z",
            madeBy: { name: "Alice" },
          },
        ],
      }).days,
    ).toBe(13);
  });

  it("works in hours and in calendar days", () => {
    const joiner = { startDate: "2026-07-01" };
    expect(
      entitlementOf({
        allowance: 22 * 480,
        firstYearByMonth: { amount: 960, most: 9600 },
        unit: "hours",
        bounds: year,
        employment: joiner,
      }).days,
    ).toBe(12 * 480);
    expect(
      entitlementOf({
        allowance: 30,
        firstYearByMonth: { amount: 3, most: 25 },
        unit: "calendarDays",
        bounds: year,
        employment: joiner,
      }).days,
    ).toBe(18);
  });

  it("cuts a Carry-over's caps as a share of the year does", () => {
    const rule: CarryOverRule = {
      ...noCarryOver,
      tiers: [{ cap: 10, expiryMonths: 6 }],
    };
    const share = entitlementOf({
      allowance: 22,
      bounds: year,
      employment: { startDate: "2026-07-01" },
    });
    expect(proRatedRule(rule, starting("2026-07-01"), "days")).toEqual(
      proRatedRule(rule, share, "days"),
    );
    expect(proRatedRule(rule, starting("2026-01-01"), "days")).toEqual(rule);
  });

  it("goes by what a closed year's Carry-over stored", () => {
    const closed = (stored?: typeof byMonth) => ({
      id: "one",
      typeId: "annual",
      yearFirstDay: year.start,
      yearLastDay: year.end,
      anchor: nextYear.start,
      rule: noCarryOver,
      allowance: 22,
      leftOver: 0,
      days: 0,
      ...(stored && { firstYearByMonth: stored }),
    });
    const employment = { startDate: "2026-07-01" };
    expect(
      entitlementOf({ ...portugal, employment, carryOvers: [closed()] }).days,
    ).toBe(11.5);
    expect(
      entitlementOf({
        ...portugal,
        firstYearByMonth: undefined,
        employment,
        carryOvers: [closed(byMonth)],
      }).days,
    ).toBe(12);
  });
});

describe("An amount for each full month, on an Administrator's pages", () => {
  const counting = {
    per: "leaveYear",
    allowance: 22,
    carryOver: noCarryOver,
    wholeFirstYear: false,
    firstYearByMonth: byMonth,
  } as const;

  it("is in the preview of someone's first Leave years", () => {
    const [first, second] = previewedYearsOf({
      leaveYear: { day: 1, month: 1 },
      startDate: "2026-07-01",
      counting,
    });
    expect(first).toMatchObject({
      amount: "12 days",
      why: "2 days for each of 6 full months",
    });
    expect(second).toMatchObject({ amount: "22 days" });
  });

  it("is what the note on a Waiting period says the part year has", () => {
    expect(
      waitingPeriodNoteOf(
        "Annual leave",
        { from: "startDate", months: 6 },
        counting,
      ),
    ).toBe(
      "Annual leave has no Waiting period, so a Worker has an amount for each full month for their first 6 months, and a full Allowance after that.",
    );
  });
});
