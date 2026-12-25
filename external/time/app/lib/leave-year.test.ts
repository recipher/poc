// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  goByStartDate,
  leaveYearAfter,
  leaveYearBefore,
  leaveYearHolding,
  leaveYearsBetween,
  leaveYearsEnded,
  leaveYearsHolding,
  leaveYearsMove,
  leaveYearsNamed,
  leaveYearsOf,
  yearOf,
} from "./leave-year.ts";
import type { LeaveYear } from "./leave-year-setting.ts";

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
        { year: 2026, bounds: { start: "2026-01-01", end: "2026-12-31" } },
        { year: 2027, bounds: { start: "2027-01-01", end: "2027-12-31" } },
      ],
    });
  });
});

describe("A Leave year that moved", () => {
  /** From `day`/`month` now, with each of `closed` closed. */
  const moved = (
    [day, month]: [number, number],
    ...closed: [start: string, end: string, cutFrom?: [string, string]][]
  ) =>
    leaveYearsOf({
      leaveYear: { day, month },
      startDate: "2025-03-01",
      carryOvers: closed.map(([yearFirstDay, yearLastDay, cutFrom]) => ({
        yearFirstDay,
        yearLastDay,
        ...(cutFrom && { cutFrom: { start: cutFrom[0], end: cutFrom[1] } }),
      })),
    });
  // ADR 0106's own: 2026 closed from 1 January, now from 1 March.
  const march = moved([1, 3], ["2026-01-01", "2026-12-31"]);
  const closed2026 = {
    year: 2026,
    bounds: { start: "2026-01-01", end: "2026-12-31" },
  };
  const cutDown = {
    year: 2026,
    bounds: { start: "2027-01-01", end: "2027-02-28" },
    cutFrom: { start: "2026-03-01", end: "2027-02-28" },
  };
  const next = {
    year: 2027,
    bounds: { start: "2027-03-01", end: "2028-02-29" },
  };

  it("leaves a closed one as it closed, and cuts the one after down to the day after it", () => {
    expect(leaveYearHolding(march, "2026-06-01")).toEqual(closed2026);
    expect(leaveYearHolding(march, "2026-12-31")).toEqual(closed2026);
    expect(leaveYearHolding(march, "2027-01-01")).toEqual(cutDown);
    expect(leaveYearHolding(march, "2027-02-28")).toEqual(cutDown);
    expect(leaveYearHolding(march, "2027-03-01")).toEqual(next);
  });

  it("puts the cut-down one between its neighbours", () => {
    expect(leaveYearAfter(march, closed2026.bounds)).toEqual(cutDown);
    expect(leaveYearAfter(march, cutDown.bounds)).toEqual(next);
    expect(leaveYearBefore(march, next.bounds)).toEqual(cutDown);
    expect(leaveYearBefore(march, cutDown.bounds)).toEqual(closed2026);
    expect(leaveYearsBetween(march, "2026-06-01", "2027-06-01")).toEqual([
      closed2026,
      cutDown,
      next,
    ]);
  });

  it("names the closed one and the cut-down one by the same `:year`, in date order", () => {
    expect(leaveYearsNamed(march, 2026)).toEqual([closed2026, cutDown]);
    expect(leaveYearsNamed(march, 2027)).toEqual([next]);
    expect(yearOf(undefined, march, "2027-02-01")).toBe(2026);
  });

  it("is still to close until it's closed, though it's short", () => {
    expect(leaveYearsEnded(march, "2027-06-01")).toEqual([cutDown]);
    expect(leaveYearsEnded(march, "2027-02-28")).toEqual([]);
  });

  it("is cut down to ten months when it moves back that far", () => {
    expect(
      leaveYearHolding(
        moved([1, 1], ["2025-03-01", "2026-02-28"]),
        "2026-03-01",
      ),
    ).toEqual({
      year: 2026,
      bounds: { start: "2026-03-01", end: "2026-12-31" },
      cutFrom: { start: "2026-01-01", end: "2026-12-31" },
    });
  });

  it("keeps a cut-down one's name and twelve months once it's closed, and cuts the next down in its turn", () => {
    // Moved to 1 March, closed, then back to 1 January.
    const back = moved(
      [1, 1],
      ["2026-01-01", "2026-12-31"],
      ["2027-01-01", "2027-02-28", ["2026-03-01", "2027-02-28"]],
    );
    const nextDown = {
      year: 2027,
      bounds: { start: "2027-03-01", end: "2027-12-31" },
      cutFrom: { start: "2027-01-01", end: "2027-12-31" },
    };
    expect(leaveYearsNamed(back, 2026)).toEqual([closed2026, cutDown]);
    expect(leaveYearsNamed(back, 2027)).toEqual([nextDown]);
    // And on to 1 April: three named 2026.
    const april = moved(
      [1, 4],
      ["2026-01-01", "2026-12-31"],
      ["2027-01-01", "2027-02-28", ["2026-03-01", "2027-02-28"]],
    );
    expect(leaveYearsNamed(april, 2026).map(({ bounds }) => bounds)).toEqual([
      { start: "2026-01-01", end: "2026-12-31" },
      { start: "2027-01-01", end: "2027-02-28" },
      { start: "2027-03-01", end: "2027-03-31" },
    ]);
  });

  it("cuts nothing down where the redrawn one starts the day after, or none has closed", () => {
    expect(
      leaveYearHolding(
        moved([1, 1], ["2026-01-01", "2026-12-31"]),
        "2027-05-01",
      ),
    ).toEqual({
      year: 2027,
      bounds: { start: "2027-01-01", end: "2027-12-31" },
    });
    expect(leaveYearHolding(moved([1, 3]), "2027-01-01")).toEqual({
      year: 2026,
      bounds: { start: "2026-03-01", end: "2027-02-28" },
    });
  });

  it("draws the ones before the first closed by today's Policy, though they overlap it", () => {
    expect(leaveYearBefore(march, closed2026.bounds)).toEqual({
      year: 2025,
      bounds: { start: "2025-03-01", end: "2026-02-28" },
    });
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

describe("A Leave year by the Start date", () => {
  /** The first days of the Leave years after the one holding the Start date. */
  const starts = (startDate: string, months: number, count: number) => {
    const years = leaveYearsOf({
      leaveYear: { from: "startDate", months },
      startDate,
      carryOvers: [],
    });
    const found = [leaveYearHolding(years, startDate)];
    while (found.length <= count) {
      found.push(leaveYearAfter(years, found.at(-1)!.bounds));
    }
    return found.map(({ bounds }) => bounds.start);
  };

  it("is twelve months, the one holding the Start date included", () => {
    expect(starts("2026-04-01", 6, 1)).toEqual(["2025-10-01", "2026-10-01"]);
    const years = leaveYearsOf({
      leaveYear: { from: "startDate", months: 6 },
      startDate: "2026-04-01",
      carryOvers: [],
    });
    expect(leaveYearHolding(years, "2026-04-01")).toEqual({
      year: 2025,
      bounds: { start: "2025-10-01", end: "2026-09-30" },
      monthsAfterStart: 6,
    });
    expect(leaveYearsNamed(years, 2026)).toMatchObject([
      { bounds: { start: "2026-10-01", end: "2027-09-30" } },
    ]);
  });

  it("starts on the month's last day where it has no such date, always by the Start date", () => {
    expect(starts("2028-02-29", 0, 4)).toEqual([
      "2028-02-29",
      "2029-02-28",
      "2030-02-28",
      "2031-02-28",
      "2032-02-29",
    ]);
    expect(starts("2026-08-31", 6, 2)).toEqual([
      "2026-02-28",
      "2027-02-28",
      "2028-02-29",
    ]);
  });

  it("may run a day over twelve months from its first day", () => {
    const years = leaveYearsOf({
      leaveYear: { from: "startDate", months: 0 },
      startDate: "2028-02-29",
      carryOvers: [],
    });
    expect(leaveYearHolding(years, "2032-02-28").bounds).toEqual({
      start: "2031-02-28",
      end: "2032-02-28",
    });
  });
});

describe("A Leave year between two closed ones that don't meet", () => {
  it("ends the day before the later", () => {
    const years = leaveYearsOf({
      leaveYear: { day: 1, month: 1 },
      startDate: "2020-03-02",
      carryOvers: [
        { yearFirstDay: "2025-01-01", yearLastDay: "2025-12-31" },
        { yearFirstDay: "2026-07-01", yearLastDay: "2027-06-30" },
      ],
    });
    expect(leaveYearHolding(years, "2026-03-01")).toEqual({
      year: 2026,
      bounds: { start: "2026-01-01", end: "2026-06-30" },
      cutFrom: { start: "2026-01-01", end: "2026-12-31" },
    });
  });
});

describe("Whether a Worker's Leave years move", () => {
  const closed2026 = [
    { yearFirstDay: "2026-01-01", yearLastDay: "2026-12-31" },
  ];
  const after2026 = (day: number, month: number) =>
    leaveYearsOf({
      leaveYear: { day, month },
      startDate: "2020-03-02",
      carryOvers: closed2026,
    });

  it("is yes when the one open today has other days, a closed one before it or not", () => {
    expect(leaveYearsMove(january, april6, "2027-06-01")).toBe(true);
    expect(leaveYearsMove(after2026(1, 1), after2026(1, 4), "2027-06-01")).toBe(
      true,
    );
    // Open on 1 February, it's cut down to end on 31 March.
    expect(leaveYearsMove(after2026(1, 1), after2026(1, 4), "2027-02-01")).toBe(
      true,
    );
  });

  it("is no when each has the same days", () => {
    expect(leaveYearsMove(january, from(1, 1), "2027-06-01")).toBe(false);
    expect(leaveYearsMove(after2026(1, 1), after2026(1, 1), "2027-06-01")).toBe(
      false,
    );
  });

  it("is yes when only one to come has other days, as in a leap year", () => {
    // 29 February is 1 March but in a leap year, the next of them 2028.
    expect(leaveYearHolding(from(29, 2), "2025-06-01")).toEqual(
      leaveYearHolding(from(1, 3), "2025-06-01"),
    );
    expect(leaveYearsMove(from(29, 2), from(1, 3), "2025-06-01")).toBe(true);
  });
});

describe("Whether Leave years go by the Start date", () => {
  /** Of the ones `year` names, 2024 and 2025 closed on a fixed day. */
  const goes = (leaveYear: LeaveYear, year: number) => {
    const years = leaveYearsOf({
      leaveYear,
      startDate: "2020-03-02",
      carryOvers: [
        { yearFirstDay: "2024-01-01", yearLastDay: "2024-12-31" },
        { yearFirstDay: "2025-01-01", yearLastDay: "2025-12-31" },
      ],
    });
    return goByStartDate(years, leaveYearsNamed(years, year));
  };
  const byStart = { from: "startDate", months: 0 } as const;

  it("is yes where their Policy starts them on it, and beside the last closed one, for the one cut down after it", () => {
    expect(goes(byStart, 2026)).toBe(true);
    expect(goes(byStart, 2025)).toBe(true);
  });

  it("is no on a fixed day, and for one that closed on a fixed day before the Policy changed", () => {
    expect(goes({ day: 1, month: 1 }, 2026)).toBe(false);
    expect(goes(byStart, 2024)).toBe(false);
  });
});
