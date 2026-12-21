// @vitest-environment node
import { describe, expect, it } from "vitest";

import { lastStartOf } from "./requirement-reminders.ts";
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
