// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { CountedIn, DayCount } from "./day-counts.ts";
import { daysOffBesideText } from "./days-off-beside.ts";
import { workingCalendarOf } from "./working-days.ts";

// What leave in calendar days stops just short of (ADR 0119), in August
// 2027: the 13th is a Friday, the 16th a Monday.

const calendarWith = ({
  holidays = [],
  ...rest
}: Partial<Parameters<typeof workingCalendarOf>[0]> & {
  holidays?: readonly string[];
} = {}) =>
  workingCalendarOf({
    worker: { country: "UY", region: null },
    legalEntity: { country: "UY", closures: [], workedHolidays: [] },
    workingWeek: [1, 2, 3, 4, 5],
    holidaysFloat: false,
    countryYears: [
      {
        country: "UY",
        year: 2027,
        holidays: holidays.map((date) => ({
          name: "Fiesta",
          date,
          regions: [],
        })),
      },
    ],
    ...rest,
  });

const said = (
  firstDay: string,
  lastDay: string | null,
  over: Partial<Parameters<typeof daysOffBesideText>[0]> = {},
) =>
  daysOffBesideText({
    counts: { unit: "calendarDays" },
    calendar: calendarWith(),
    span: { firstDay, lastDay },
    employed: { startDate: "2020-01-01", leavingDate: null },
    forApprover: false,
    standing: [],
    today: "2027-06-15",
    ...over,
  });

describe("days off beside leave in calendar days", () => {
  it("names the weekend on either side of Monday to Friday", () => {
    expect(said("2027-08-16", "2027-08-20")).toBe(
      "Stops short of days you don’t work: Sat 14 Aug and Sun 15 Aug just before it, Sat 21 Aug and Sun 22 Aug just after it.",
    );
  });

  it("names only the side days off are on, and only the days it doesn't take in", () => {
    expect(said("2027-08-17", "2027-08-20")).toBe(
      "Stops short of days you don’t work: Sat 21 Aug and Sun 22 Aug just after it.",
    );
    expect(said("2027-08-16", "2027-08-19")).toBe(
      "Stops short of days you don’t work: Sat 14 Aug and Sun 15 Aug just before it.",
    );
    expect(said("2027-08-17", "2027-08-21")).toBe(
      "Stops short of days you don’t work: Sun 22 Aug just after it.",
    );
  });

  it("says nothing of leave between Working days, or that takes the days off in", () => {
    expect(said("2027-08-17", "2027-08-19")).toBeUndefined();
    expect(said("2027-08-14", "2027-08-22")).toBeUndefined();
  });

  it.each(["days", "hours", "weeks"] as const)(
    "says nothing of leave in %s",
    (unit) => {
      expect(
        said("2027-08-16", "2027-08-20", { counts: { unit } }),
      ).toBeUndefined();
    },
  );

  it("runs on through a Holiday and a Closure, more than two days named by their ends", () => {
    const calendar = calendarWith({
      holidays: ["2027-08-23"],
      legalEntity: {
        country: "UY",
        closures: [{ date: "2027-08-24" }],
        workedHolidays: [],
      },
    });
    expect(said("2027-08-17", "2027-08-20", { calendar })).toBe(
      "Stops short of days you don’t work: Sat 21 Aug to Tue 24 Aug just after it.",
    );
  });

  it("stops at a Holiday the Worker works, as their Legal Entity does or as it floats", () => {
    const holidays = ["2027-08-23"];
    const worked = calendarWith({
      holidays,
      legalEntity: { country: "UY", closures: [], workedHolidays: holidays },
    });
    const floating = calendarWith({ holidays, holidaysFloat: true });
    for (const calendar of [worked, floating]) {
      expect(said("2027-08-17", "2027-08-20", { calendar })).toBe(
        "Stops short of days you don’t work: Sat 21 Aug and Sun 22 Aug just after it.",
      );
    }
  });

  it("goes by the Working pattern in force", () => {
    // Mondays to Thursdays.
    const calendar = calendarWith({
      patterns: [
        {
          id: "p",
          from: "2027-01-04",
          weeks: 1,
          minutes: [480, 480, 480, 480, 0, 0, 0],
        },
      ],
    });
    expect(said("2027-08-17", "2027-08-19", { calendar })).toBe(
      "Stops short of days you don’t work: Fri 20 Aug to Sun 22 Aug just after it.",
    );
  });

  it("names no day outside the Worker's employment", () => {
    const employed = { startDate: "2027-08-16", leavingDate: "2027-08-21" };
    expect(said("2027-08-16", "2027-08-20", { employed })).toBe(
      "Stops short of days you don’t work: Sat 21 Aug just after it.",
    );
  });

  it("speaks of the Worker to an Approver, and only of the first day while there's no last", () => {
    expect(said("2027-08-16", null, { forApprover: true })).toBe(
      "Stops short of days they don’t work: Sat 14 Aug and Sun 15 Aug just before it.",
    );
  });
});

describe("days off that cost nothing more, or are spoken for", () => {
  it("leaves out a day beside it its Day count leaves out", () => {
    const dayCount = { days: "exceptHolidaysAndRestDay", restDay: 7 } as const;
    expect(
      said("2027-08-16", "2027-08-20", {
        counts: { unit: "calendarDays", dayCount },
      }),
    ).toBe(
      "Stops short of days you don’t work: Sat 14 Aug just before it, Sat 21 Aug just after it.",
    );
    expect(
      said("2027-08-16", "2027-08-20", {
        counts: {
          unit: "calendarDays",
          dayCount: { days: "exceptHolidays" },
        },
        calendar: calendarWith({ holidays: ["2027-08-23"] }),
      }),
    ).toBe(
      "Stops short of days you don’t work: Sat 14 Aug and Sun 15 Aug just before it, Sat 21 Aug and Sun 22 Aug just after it.",
    );
  });

  it("leaves out those other Time off holds, but never its own", () => {
    const whole = { startsAfternoon: false, endsMorning: false };
    const before = {
      id: "before",
      firstDay: "2027-08-09",
      lastDay: "2027-08-15",
      ...whole,
    };
    const own = {
      id: "own",
      firstDay: "2027-08-16",
      lastDay: "2027-08-22",
      ...whole,
    };
    expect(
      said("2027-08-16", "2027-08-20", { standing: [before, own], own: "own" }),
    ).toBe(
      "Stops short of days you don’t work: Sat 21 Aug and Sun 22 Aug just after it.",
    );
  });
});

describe("days off beside leave that crosses a switch", () => {
  // From Wednesday 18 August 2027.
  const switched = (from: CountedIn, to: CountedIn) => ({
    counts: (date: string) => (date < "2027-08-18" ? from : to),
  });
  const inDays: CountedIn = { unit: "days" };
  const every: CountedIn = { unit: "calendarDays" };
  const without = (dayCount: DayCount): CountedIn => ({ ...every, dayCount });

  it("names only those beside its end in calendar days", () => {
    expect(said("2027-08-16", "2027-08-20", switched(inDays, every))).toBe(
      "Stops short of days you don’t work: Sat 21 Aug and Sun 22 Aug just after it.",
    );
    expect(said("2027-08-16", "2027-08-20", switched(every, inDays))).toBe(
      "Stops short of days you don’t work: Sat 14 Aug and Sun 15 Aug just before it.",
    );
  });

  it("goes by the Day count of each end", () => {
    const butSundays = without({
      days: "exceptHolidaysAndRestDay",
      restDay: 7,
    });
    expect(said("2027-08-16", "2027-08-20", switched(every, butSundays))).toBe(
      "Stops short of days you don’t work: Sat 14 Aug and Sun 15 Aug just before it, Sat 21 Aug just after it.",
    );
  });
});
