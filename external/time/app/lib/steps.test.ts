import { describe, expect, it } from "vitest";

import { yearFrom, yearsFrom } from "../test/leave-years.ts";
import type { Employment } from "./balances.ts";
import { leaveYearHolding } from "./leave-year.ts";
import type { LeaveYear } from "./leave-year-setting.ts";
import {
  allowanceBySteps,
  type Steps,
  stepsFromRule,
  stepsProblem,
} from "./steps.ts";

// Steps (ADR 0105): the Allowance a Leave year has by a Worker's Length of
// service, and the next one to come. The schemes are the four the ADR was
// tested against, and its own worked example.

const january: LeaveYear = { day: 1, month: 1 };

/** The Leave year, from `start`, that holds a day. */
const holding = (start: LeaveYear) => (day: string) =>
  leaveYearHolding(yearsFrom(start), day).bounds;

const years = (count: number, months = 0) => count * 12 + months;

/** What `steps` over `allowance` give in the Leave year starting in `year`. */
const inYear = (
  year: number,
  { allowance, ...steps }: Steps & { allowance: number },
  employment: Employment,
  start = january,
) =>
  allowanceBySteps({
    allowance,
    steps,
    bounds: yearFrom(start, year).bounds,
    employment,
    yearHolding: holding(start),
  });

/** 25 days, 1 more a year to 30. */
const contractual = {
  allowance: 25,
  countFrom: "reachedIn",
  list: [
    { months: years(1), allowance: 26 },
    { months: years(2), allowance: 27 },
    { months: years(3), allowance: 28 },
    { months: years(4), allowance: 29 },
    { months: years(5), allowance: 30 },
  ],
} as const;

/** The ADR's example: 29 days, 30 at 5 years. */
const atFiveYears = (countFrom: Steps["countFrom"]) => ({
  allowance: 29,
  countFrom,
  list: [{ months: years(5), allowance: 30 }],
});

/** Austria's: 30, 36 at 25 years. */
const austria = {
  allowance: 30,
  countFrom: "reachedIn",
  list: [{ months: years(25), allowance: 36 }],
} as const;

describe("the Allowance by Steps", () => {
  it("is the Type's own without any, with no next", () => {
    expect(
      allowanceBySteps({
        allowance: 25,
        bounds: yearFrom(january, 2031).bounds,
        employment: { startDate: "2020-03-01" },
        yearHolding: holding(january),
      }),
    ).toEqual({ allowance: 25 });
  });

  it("grows by the contractual scheme a year at a time, to its last Step", () => {
    const employment = { startDate: "2026-07-01" };
    expect(
      [2026, 2027, 2028, 2029, 2030, 2031, 2032].map(
        (year) => inYear(year, contractual, employment).allowance,
      ),
    ).toEqual([25, 26, 27, 28, 29, 30, 30]);
  });

  it("says the Step behind it and the next, by the first day of the Leave year that counts for", () => {
    const employment = { startDate: "2026-07-01" };
    expect(inYear(2026, contractual, employment)).toEqual({
      allowance: 25,
      next: {
        months: 12,
        allowance: 26,
        reachedOn: "2027-07-01",
        countsFrom: "2027-01-01",
      },
    });
    expect(inYear(2030, contractual, employment)).toEqual({
      allowance: 29,
      step: { months: 48, allowance: 29, reachedOn: "2030-07-01" },
      next: {
        months: 60,
        allowance: 30,
        reachedOn: "2031-07-01",
        countsFrom: "2031-01-01",
      },
    });
    expect(inYear(2031, contractual, employment)).toEqual({
      allowance: 30,
      step: { months: 60, allowance: 30, reachedOn: "2031-07-01" },
    });
  });

  it("counts a Step for the Leave year it's reached in, or from the next", () => {
    const employment = { startDate: "2026-07-01" };
    const both = (year: number) =>
      (["reachedIn", "next"] as const).map(
        (countFrom) =>
          inYear(year, atFiveYears(countFrom), employment).allowance,
      );
    expect(both(2030)).toEqual([29, 29]);
    expect(both(2031)).toEqual([30, 29]);
    expect(both(2032)).toEqual([30, 30]);
    expect(inYear(2030, atFiveYears("next"), employment).next).toEqual({
      months: 60,
      allowance: 30,
      reachedOn: "2031-07-01",
      countsFrom: "2032-01-01",
    });
  });

  it("counts one reached on the day measured, a year's first day for that year under both", () => {
    const onTheFirst = { startDate: "2026-01-01" };
    for (const countFrom of ["reachedIn", "next"] as const) {
      expect(
        inYear(2030, atFiveYears(countFrom), onTheFirst).next?.countsFrom,
      ).toBe("2031-01-01");
      expect(inYear(2031, atFiveYears(countFrom), onTheFirst).allowance).toBe(
        30,
      );
    }
    // Its last day, and the day after.
    expect(
      ["2025-12-31", "2026-01-01"].map(
        (startDate) =>
          inYear(2030, atFiveYears("reachedIn"), { startDate }).allowance,
      ),
    ).toEqual([30, 29]);
  });

  it("isn't given to a Worker who leaves before reaching it, nor promised to one who will", () => {
    const leaves = (leavingDate: string) => ({
      startDate: "2026-07-01",
      leavingDate,
    });
    for (const countFrom of ["reachedIn", "next"] as const) {
      const steps = atFiveYears(countFrom);
      expect(inYear(2031, steps, leaves("2031-03-31"))).toEqual({
        allowance: 29,
      });
      expect(inYear(2030, steps, leaves("2031-06-30")).next).toBeUndefined();
    }
    const last = leaves("2031-07-01");
    expect(inYear(2031, atFiveYears("reachedIn"), last).allowance).toBe(30);
    // Reached, but no later Leave year of theirs for it to count for.
    expect(inYear(2031, atFiveYears("next"), last)).toEqual({ allowance: 29 });
  });

  it("is reached on the same date that many months on, or the month's last day", () => {
    const halfYear = {
      allowance: 10,
      countFrom: "reachedIn",
      list: [{ months: 6, allowance: 11 }],
    } as const;
    expect(
      inYear(2026, halfYear, { startDate: "2026-08-31" }).next?.reachedOn,
    ).toBe("2027-02-28");
    const aYear = { ...halfYear, list: [{ months: 12, allowance: 11 }] };
    expect(
      inYear(2028, aYear, { startDate: "2028-02-29" }).next?.reachedOn,
    ).toBe("2029-02-28");
  });

  it("names as next what the Leave year will really have, where two Steps count from the same one", () => {
    const twice = {
      allowance: 20,
      countFrom: "reachedIn",
      list: [
        { months: 12, allowance: 21 },
        { months: 15, allowance: 22 },
        { months: 24, allowance: 23 },
      ],
    } as const;
    const employment = { startDate: "2026-03-01" };
    expect(inYear(2026, twice, employment).next).toEqual({
      months: 15,
      allowance: 22,
      reachedOn: "2027-06-01",
      countsFrom: "2027-01-01",
    });
    expect(inYear(2027, twice, employment).allowance).toBe(22);
  });

  it("gives Japan's, Austria's and South Korea's amounts", () => {
    // Japan, a Leave year from 1 October for a Start date of 1 April.
    const japan = {
      allowance: 10,
      countFrom: "reachedIn",
      list: [
        { months: years(1, 6), allowance: 11 },
        { months: years(2, 6), allowance: 12 },
        { months: years(3, 6), allowance: 14 },
        { months: years(4, 6), allowance: 16 },
        { months: years(5, 6), allowance: 18 },
        { months: years(6, 6), allowance: 20 },
      ],
    } as const;
    const october = { day: 1, month: 10 };
    for (const countFrom of ["reachedIn", "next"] as const) {
      expect(
        [2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033].map(
          (year) =>
            inYear(
              year,
              { ...japan, countFrom },
              { startDate: "2026-04-01" },
              october,
            ).allowance,
        ),
      ).toEqual([10, 11, 12, 14, 16, 18, 20, 20]);
    }
    expect(
      [2050, 2051].map(
        (year) => inYear(year, austria, { startDate: "2026-09-01" }).allowance,
      ),
    ).toEqual([30, 36]);
    const korea = {
      allowance: 15,
      countFrom: "next",
      list: [3, 5, 7, 9, 11, 13, 15, 17, 19, 21].map((service, index) => ({
        months: years(service),
        allowance: 16 + index,
      })),
    } as const;
    expect(
      [2029, 2030, 2031, 2032, 2047, 2048].map(
        (year) => inYear(year, korea, { startDate: "2026-03-01" }).allowance,
      ),
    ).toEqual([15, 16, 16, 17, 24, 25]);
  });

  it("counts service from the Service date where there is one", () => {
    // Credited 24 years 6 months on joining.
    const credited = { startDate: "2026-09-01", serviceDate: "2002-03-01" };
    expect(inYear(2026, austria, credited)).toEqual({
      allowance: 30,
      next: {
        months: 300,
        allowance: 36,
        reachedOn: "2027-03-01",
        countsFrom: "2027-01-01",
      },
    });
    expect(inYear(2027, austria, credited)).toEqual({
      allowance: 36,
      step: { months: 300, allowance: 36, reachedOn: "2027-03-01" },
    });
    expect(
      inYear(2027, austria, { ...credited, serviceDate: null }).allowance,
    ).toBe(30);
  });

  it("gives a Worker who joins with enough service its Step from their Start date, under both", () => {
    const enough = { startDate: "2026-09-01", serviceDate: "2001-03-01" };
    for (const countFrom of ["reachedIn", "next"] as const) {
      const steps = { ...austria, countFrom };
      expect(inYear(2026, steps, enough)).toEqual({
        allowance: 36,
        step: { months: 300, allowance: 36, reachedOn: "2026-03-01" },
      });
    }
  });

  it("never has the next Step count from before the Start date", () => {
    const next = (startDate: string) =>
      inYear(2025, austria, { startDate, serviceDate: "2001-03-01" }).next;
    expect(next("2026-09-01")).toMatchObject({
      reachedOn: "2026-03-01",
      countsFrom: "2026-09-01",
    });
    // Reached years before they start.
    expect(next("2028-09-01")).toMatchObject({
      reachedOn: "2026-03-01",
      countsFrom: "2028-09-01",
    });
  });
});

describe("what's wrong with a list of Steps", () => {
  const step = (months: number, allowance: number) => ({ months, allowance });

  it("is nothing where each gives more than the one before, in any order, from 1 month to 50 years", () => {
    expect(stepsProblem(25, [])).toBeUndefined();
    expect(
      stepsProblem(25, [step(600, 30), step(1, 25.5), step(18, 27)]),
    ).toBeUndefined();
  });

  it("is the line of the first that's out of range, repeated, or gives no more", () => {
    for (const months of [0, 601, 1.5, Number.NaN]) {
      expect(stepsProblem(25, [step(12, 26), step(months, 27)])).toEqual({
        index: 1,
        reason: "months",
      });
    }
    expect(stepsProblem(25, [step(12, 26), step(12, 27)])).toEqual({
      index: 1,
      reason: "repeated",
    });
    // The first gives no more than the Type's own Allowance.
    expect(stepsProblem(25, [step(24, 27), step(12, 25)])).toEqual({
      index: 1,
      reason: "notMore",
    });
    expect(stepsProblem(25, [step(24, 27), step(12, 27)])).toEqual({
      index: 0,
      reason: "notMore",
    });
  });
});

describe("Steps filled in from a rule", () => {
  const korea = { more: 1, everyYears: 2, fromYears: 3, upTo: 25 };

  it("are South Korea's ten, from 1 more every 2 years, from 3 years, up to 25 days", () => {
    expect(stepsFromRule(15, korea)).toEqual([
      { months: 36, allowance: 16 },
      { months: 60, allowance: 17 },
      { months: 84, allowance: 18 },
      { months: 108, allowance: 19 },
      { months: 132, allowance: 20 },
      { months: 156, allowance: 21 },
      { months: 180, allowance: 22 },
      { months: 204, allowance: 23 },
      { months: 228, allowance: 24 },
      { months: 252, allowance: 25 },
    ]);
  });

  it("stop at the last whole one before the most it gives, and at 50 years", () => {
    expect(
      stepsFromRule(25, { more: 2, everyYears: 1, fromYears: 1, upTo: 30 }),
    ).toEqual([
      { months: 12, allowance: 27 },
      { months: 24, allowance: 29 },
    ]);
    expect(
      stepsFromRule(20, { more: 0.5, everyYears: 20, fromYears: 10, upTo: 99 }),
    ).toEqual([
      { months: 120, allowance: 20.5 },
      { months: 360, allowance: 21 },
      { months: 600, allowance: 21.5 },
    ]);
  });

  it("are none where it isn't a rule, or gives no more than the Allowance", () => {
    for (const wrong of [
      { more: 0 },
      { more: -1 },
      { more: Number.NaN },
      { everyYears: 0 },
      { everyYears: 1.5 },
      { fromYears: 0 },
      { fromYears: 51 },
      { upTo: 15 },
      { upTo: Number.NaN },
    ]) {
      expect(stepsFromRule(15, { ...korea, ...wrong })).toEqual([]);
    }
  });
});
