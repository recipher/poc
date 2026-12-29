// @vitest-environment node
import { describe, expect, it } from "vitest";

import { lastFitOf, lastStartOf } from "./requirement-reminders.ts";
import { totalRequirementOf } from "./totals.ts";
import type { TotalRequirement } from "./scheduling.ts";
import type { WorkingCalendar } from "./working-days.ts";

// A Worker in France on Monday to Friday, with Christmas Day on Friday 25
// December 2026.
const calendar: WorkingCalendar = {
  workingWeek: [1, 2, 3, 4, 5],
  holidays: { "2026-12-25": "Christmas Day" },
  closures: {},
  workedHolidays: {},
  floatingHolidays: {},
};

/** The Leave year from 1 January 2026. */
const year2026 = { start: "2026-01-01", end: "2026-12-31" };

describe("The last day a Requirement's Block could start", () => {
  it("is the last Working day a Block running to its Season's end could start and still meet it", () => {
    // Wednesday 30 September back 15 Working days: Thursday 10 September.
    expect(
      lastStartOf({
        requirement: {
          length: { amount: 3, unit: "weeks" },
          season: { firstDay: "2026-05-01", lastDay: "2026-09-30" },
        },
        calendar,
        bounds: year2026,
      }),
    ).toBe("2026-09-10");
  });

  it("runs to the Leave year's end for a Requirement without a Season, skipping Holidays", () => {
    // Thursday 31 December back 5 Working days, Christmas Day none:
    // Thursday 24 December.
    expect(
      lastStartOf({
        requirement: { length: { amount: 1, unit: "weeks" } },
        calendar,
        bounds: year2026,
      }),
    ).toBe("2026-12-24");
  });

  it("counts a week as the days the Worker works one on the day it starts", () => {
    // Three days a week, Monday, Tuesday and Wednesday: 2 weeks are 6
    // Working days, back from Wednesday 30 December to Monday 21.
    expect(
      lastStartOf({
        requirement: { length: { amount: 2, unit: "weeks" } },
        calendar: { ...calendar, workingWeek: [1, 2, 3] },
        bounds: year2026,
      }),
    ).toBe("2026-12-21");
  });

  it("is none when the Season hasn't the Working days for it", () => {
    expect(
      lastStartOf({
        requirement: {
          length: { amount: 3, unit: "weeks" },
          season: { firstDay: "2026-09-21", lastDay: "2026-09-30" },
        },
        calendar,
        bounds: year2026,
      }),
    ).toBeUndefined();
  });
});

describe("The last day what's still to book of a total would fit", () => {
  // Denmark's 4 weeks in its Leave year to Monday 31 August 2026, for a
  // Worker on Monday to Friday.
  const danish: WorkingCalendar = { ...calendar, holidays: {} };
  const danish2025 = { start: "2025-09-01", end: "2026-08-31" };
  const fourWeeks: TotalRequirement = {
    kind: "total",
    id: "four-weeks",
    length: { amount: 4, unit: "weeks" },
  };
  const off = (
    firstDay: string,
    lastDay: string | null,
    half: { startsAfternoon?: boolean; endsMorning?: boolean } = {},
  ) => ({
    firstDay,
    lastDay,
    startsAfternoon: false,
    endsMorning: false,
    ...half,
  });
  const span = (...args: [string, string, Parameters<typeof off>[2]?]) => ({
    ...off(...args),
    lastDay: args[1],
  });

  /** The last fit with `booked` of the total's Type, and `others` besides. */
  const lastFit = ({
    booked = [],
    others = [],
    ...over
  }: {
    booked?: ReturnType<typeof span>[];
    others?: ReturnType<typeof off>[];
    calendar?: WorkingCalendar;
    leavingDate?: string;
    today?: string;
  }) => {
    const judging = {
      calendar: over.calendar ?? danish,
      bounds: danish2025,
      employed: {
        startDate: "2020-01-06",
        leavingDate: over.leavingDate ?? null,
      },
      today: over.today ?? "2025-09-15",
    };
    const total = totalRequirementOf({
      dayCount: undefined,
      ...judging,
      rules: [fourWeeks],
      pieces: booked,
    })!;
    return lastFitOf({
      dayCount: undefined,
      ...judging,
      total,
      standing: [...booked, ...others],
    });
  };

  it("leaves all of it before the Leave year's end, where nothing is booked", () => {
    // 20 Working days back from Monday 31 August.
    expect(lastFit({})).toBe("2026-08-04");
  });

  it("leaves only what's missing, where some is booked", () => {
    // 2.5 weeks booked, so 7.5 days: half of Thursday 20 August on.
    const booked = [
      span("2026-02-02", "2026-02-13"),
      span("2026-03-02", "2026-03-04", { endsMorning: true }),
    ];
    expect(lastFit({ booked })).toBe("2026-08-20");
  });

  it("skips days taken up by their Time off, of its own Type or another", () => {
    const booked = [
      span("2026-02-02", "2026-02-13"),
      // The Leave year's last week and a day, so 0.8 weeks are missing.
      span("2026-08-24", "2026-08-31"),
    ];
    expect(lastFit({ booked })).toBe("2026-08-18");
    // From the afternoon of Friday 14 August: half of it is free, then
    // Thursday 13 back to Monday 10, 4.5 days for the 4 missing.
    const others = [off("2026-08-14", "2026-08-21", { startsAfternoon: true })];
    expect(lastFit({ booked, others })).toBe("2026-08-10");
  });

  it("takes an open Absence as taking up the days to today, not those to come", () => {
    const others = [off("2026-07-01", null)];
    expect(lastFit({ others, today: "2026-08-03" })).toBe("2026-08-04");
    // From Monday 10 August only 16 are left, so 4 more before it began.
    expect(lastFit({ others, today: "2026-08-07" })).toBe("2026-06-25");
  });

  it("is none where what's missing no longer fits", () => {
    // Maternity leave from 22 September to past the year's end leaves 15.
    expect(lastFit({ others: [off("2025-09-22", "2026-10-02")] })).toBe(
      undefined,
    );
  });

  it("counts each day by the Working pattern in force on it", () => {
    // Monday to Wednesday from Monday 24 August: 4 days there are 1.33
    // weeks, so 2.67 more are 13.33 days at five a week, 14 back from
    // Friday 21.
    const patterns = [
      {
        id: "pattern",
        from: "2026-08-24",
        weeks: 1,
        minutes: [450, 450, 450, 0, 0, 0, 0],
      },
    ];
    expect(lastFit({ calendar: { ...danish, patterns } })).toBe("2026-08-04");
  });

  it("leaves it before the Leaving date, where they leave before the year's end", () => {
    // Cut down to 4.5 days, before Sunday 30 November 2025.
    expect(lastFit({ leavingDate: "2025-11-30" })).toBe("2025-11-24");
  });
});
