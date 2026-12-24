// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  leaveYearAfter,
  leaveYearBefore,
  leaveYearHolding,
  leaveYearsBetween,
  leaveYearsEnded,
  leaveYearsHolding,
  leaveYearsNamed,
  leaveYearsOf,
  yearOf,
} from "./leave-year.ts";

// A Worker's Leave years: which one holds a day, which ones a page's
// `:year` names, and which come before and after. `:year` is the calendar
// year a Leave year starts in.

/** The Leave years of a Worker whose Policy starts them on `month`/`day`. */
const from = (day: number, month: number) =>
  leaveYearsOf({
    leaveYear: { day, month },
    startDate: "2020-03-02",
    carryOvers: [],
  });
const january = from(1, 1);
const april6 = from(6, 4);

describe("The Leave year holding a day", () => {
  it("runs from 1 January to 31 December when it starts on 1 January", () => {
    const year2026 = {
      year: 2026,
      bounds: { start: "2026-01-01", end: "2026-12-31" },
    };
    expect(leaveYearHolding(january, "2026-01-01")).toEqual(year2026);
    expect(leaveYearHolding(january, "2026-12-31")).toEqual(year2026);
  });

  it("starts in the calendar year before for a day before the start", () => {
    expect(leaveYearHolding(april6, "2026-04-05")).toEqual({
      year: 2025,
      bounds: { start: "2025-04-06", end: "2026-04-05" },
    });
  });

  it("starts in the day's calendar year from the start on", () => {
    const year2026 = {
      year: 2026,
      bounds: { start: "2026-04-06", end: "2027-04-05" },
    };
    expect(leaveYearHolding(april6, "2026-04-06")).toEqual(year2026);
    expect(leaveYearHolding(april6, "2026-12-31")).toEqual(year2026);
  });

  it("ends on 29 February when the next starts on 1 March of a leap year", () => {
    expect(leaveYearHolding(from(1, 3), "2027-06-01").bounds).toEqual({
      start: "2027-03-01",
      end: "2028-02-29",
    });
  });
});

describe("The Leave years a `:year` names", () => {
  it("are the one starting in it", () => {
    expect(leaveYearsNamed(april6, 2026)).toEqual([
      { year: 2026, bounds: { start: "2026-04-06", end: "2027-04-05" } },
    ]);
  });
});

describe("The Leave years before and after another", () => {
  it("are the ones that end the day before it and start the day after", () => {
    const { bounds } = leaveYearHolding(april6, "2026-07-01");
    expect(leaveYearBefore(april6, bounds)).toEqual({
      year: 2025,
      bounds: { start: "2025-04-06", end: "2026-04-05" },
    });
    expect(leaveYearAfter(april6, bounds)).toEqual({
      year: 2027,
      bounds: { start: "2027-04-06", end: "2028-04-05" },
    });
  });
});

describe("The Leave years of several days", () => {
  it("are each one holding any of them, once, in date order", () => {
    expect(
      leaveYearsHolding(april6, [
        "2028-05-01",
        "2026-04-05",
        "2025-04-06",
        "2028-05-02",
      ]).map(({ year }) => year),
    ).toEqual([2025, 2028]);
    expect(leaveYearsHolding(april6, [])).toEqual([]);
  });

  it("run, between two days, from the one holding the first to the one holding the last", () => {
    const between = (first: string, last: string) =>
      leaveYearsBetween(april6, first, last).map(({ year }) => year);
    expect(between("2026-04-05", "2028-04-06")).toEqual([
      2025, 2026, 2027, 2028,
    ]);
    // Both in one, whichever comes first.
    expect(between("2026-06-01", "2026-05-01")).toEqual([2026]);
    expect(between("2028-06-01", "2026-05-01")).toEqual([]);
  });
});

describe("The Leave years ended since the last closed", () => {
  /** A Worker's from 1 January, the calendar years `closed` closed. */
  const closing = (...closed: number[]) =>
    leaveYearsOf({
      leaveYear: { day: 1, month: 1 },
      startDate: "2020-03-02",
      carryOvers: closed.map((year) => ({
        yearFirstDay: `${year}-01-01`,
        yearLastDay: `${year}-12-31`,
      })),
    });
  const ended = (...args: Parameters<typeof leaveYearsEnded>) =>
    leaveYearsEnded(...args).map(({ year }) => year);

  it("are each one after it that's over, oldest first", () => {
    expect(ended(closing(2025, 2026), "2029-12-31")).toEqual([2027, 2028]);
    expect(ended(closing(2025, 2026), "2030-01-01")).toEqual([
      2027, 2028, 2029,
    ]);
  });

  it("are none once the last to end is closed", () => {
    expect(ended(closing(2028), "2029-01-01")).toEqual([]);
  });

  it("are only the last to end with none closed", () => {
    expect(ended(closing(), "2029-01-05")).toEqual([2028]);
  });

  it("go by another closed one when it's given", () => {
    expect(
      ended(closing(2026, 2027), "2029-01-05", {
        start: "2026-01-01",
        end: "2026-12-31",
      }),
    ).toEqual([2027, 2028]);
  });
});

describe("What a Worker's Leave years are worked out from", () => {
  it("holds their Start date and each closed Leave year once, oldest first", () => {
    const year = (first: string, last: string) => ({
      yearFirstDay: first,
      yearLastDay: last,
    });
    expect(
      leaveYearsOf({
        leaveYear: { day: 1, month: 4 },
        startDate: "2025-02-03",
        carryOvers: [
          year("2027-01-01", "2027-12-31"),
          year("2026-01-01", "2026-12-31"),
          // Another Type's, of the same year.
          year("2027-01-01", "2027-12-31"),
        ],
      }),
    ).toEqual({
      leaveYear: { day: 1, month: 4 },
      startDate: "2025-02-03",
      closed: [
        { start: "2026-01-01", end: "2026-12-31" },
        { start: "2027-01-01", end: "2027-12-31" },
      ],
    });
  });

  it("changes no Leave year yet", () => {
    const years = leaveYearsOf({
      leaveYear: { day: 1, month: 4 },
      startDate: "2027-02-03",
      carryOvers: [{ yearFirstDay: "2026-01-01", yearLastDay: "2026-12-31" }],
    });
    expect(leaveYearHolding(years, "2026-12-31").bounds).toEqual({
      start: "2026-04-01",
      end: "2027-03-31",
    });
    expect(leaveYearsNamed(years, 2026)).toHaveLength(1);
  });
});

describe("`:year`", () => {
  it("is the Leave year today falls in when not given", () => {
    expect(yearOf(undefined, april6, "2026-02-01")).toBe(2025);
  });

  it("is the year given, whatever today is", () => {
    expect(yearOf("2031", april6, "2026-02-01")).toBe(2031);
  });

  it("is nothing for anything but a four-digit year", () => {
    for (const param of ["26", "twenty", "2026x", "02026", "-202", "0999"]) {
      expect(yearOf(param, january, "2026-02-01")).toBeUndefined();
    }
  });
});
