// @vitest-environment node
import { describe, expect, it } from "vitest";

import { blocksOf } from "./blocks.ts";
import type { WorkingCalendar } from "./working-days.ts";

// A Worker's Monday-to-Friday week with the UK's Easter 2027, and a
// Closure on Friday 9 April.
const calendar: WorkingCalendar = {
  workingWeek: [1, 2, 3, 4, 5],
  holidays: { "2027-03-26": "Good Friday", "2027-03-29": "Easter Monday" },
  closures: { "2027-04-09": "Office move" },
  workedHolidays: {},
  floatingHolidays: {},
};

/** A piece of Time off, whole days unless it says a Half day. */
const piece = (
  firstDay: string,
  lastDay: string,
  halves: { startsAfternoon?: boolean; endsMorning?: boolean } = {},
) => ({
  firstDay,
  lastDay,
  startsAfternoon: halves.startsAfternoon ?? false,
  endsMorning: halves.endsMorning ?? false,
});

describe("Blocks", () => {
  it("are none without Time off", () => {
    expect(blocksOf([], calendar)).toEqual([]);
  });

  it("join pieces with no Working day between them, in any order, counting their Working days", () => {
    // Monday 1 to Friday 5 March, then Monday 8 to Friday 12: a weekend
    // between; and Monday 15 to Thursday 18 straight after.
    expect(
      blocksOf(
        [
          piece("2027-03-15", "2027-03-18"),
          piece("2027-03-01", "2027-03-05"),
          piece("2027-03-08", "2027-03-12"),
        ],
        calendar,
      ),
    ).toEqual([{ ...piece("2027-03-01", "2027-03-18"), days: 14 }]);
  });

  it("join touching and overlapping pieces into one", () => {
    expect(
      blocksOf(
        [piece("2027-03-01", "2027-03-03"), piece("2027-03-02", "2027-03-04")],
        calendar,
      ),
    ).toEqual([{ ...piece("2027-03-01", "2027-03-04"), days: 4 }]);
  });

  it("join across Holidays and Closures, which count nothing", () => {
    // Monday 22 to Thursday 25 March, then Tuesday 30 to Thursday 8
    // April: Good Friday, the weekend and Easter Monday between; then
    // Monday 12, after the Closure on Friday 9 and the weekend.
    expect(
      blocksOf(
        [
          piece("2027-03-22", "2027-03-25"),
          piece("2027-03-30", "2027-04-08"),
          piece("2027-04-12", "2027-04-12"),
        ],
        calendar,
      ),
    ).toEqual([{ ...piece("2027-03-22", "2027-04-12"), days: 13 }]);
  });

  it("are apart once a Working day comes between, whether or not other Time off covers it", () => {
    expect(
      blocksOf(
        [piece("2027-03-01", "2027-03-04"), piece("2027-03-08", "2027-03-12")],
        calendar,
      ),
    ).toEqual([
      { ...piece("2027-03-01", "2027-03-04"), days: 4 },
      { ...piece("2027-03-08", "2027-03-12"), days: 5 },
    ]);
  });

  it("are apart once a Half day is left working between them", () => {
    // Monday 1 to Friday 5 March's morning, then from Monday 8: the
    // Friday afternoon is left working.
    expect(
      blocksOf(
        [
          piece("2027-03-01", "2027-03-05", { endsMorning: true }),
          piece("2027-03-08", "2027-03-10"),
        ],
        calendar,
      ),
    ).toEqual([
      {
        ...piece("2027-03-01", "2027-03-05", { endsMorning: true }),
        days: 4.5,
      },
      { ...piece("2027-03-08", "2027-03-10"), days: 3 },
    ]);
    // To Friday 5, then from Monday 8's afternoon: its morning is left
    // working.
    expect(
      blocksOf(
        [
          piece("2027-03-01", "2027-03-05"),
          piece("2027-03-08", "2027-03-10", { startsAfternoon: true }),
        ],
        calendar,
      ),
    ).toEqual([
      { ...piece("2027-03-01", "2027-03-05"), days: 5 },
      {
        ...piece("2027-03-08", "2027-03-10", { startsAfternoon: true }),
        days: 2.5,
      },
    ]);
  });

  it("join a morning and an afternoon off on the same day, and count Half days at their ends as half", () => {
    expect(
      blocksOf(
        [
          piece("2027-03-02", "2027-03-05", {
            startsAfternoon: true,
            endsMorning: true,
          }),
          piece("2027-03-05", "2027-03-08", { startsAfternoon: true }),
        ],
        calendar,
      ),
    ).toEqual([
      {
        ...piece("2027-03-02", "2027-03-08", { startsAfternoon: true }),
        days: 4.5,
      },
    ]);
  });

  it("run on across the end of a Leave year", () => {
    // Wednesday 29 December 2027 to Friday 7 January 2028, in two
    // pieces either side of the year's end, a weekend between.
    expect(
      blocksOf(
        [piece("2027-12-29", "2027-12-31"), piece("2028-01-03", "2028-01-07")],
        calendar,
      ),
    ).toEqual([{ ...piece("2027-12-29", "2028-01-07"), days: 8 }]);
  });
});
