// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  leaveYearAfter,
  leaveYearHolding,
  leaveYearsOf,
} from "./leave-year.ts";
import { seasonIn } from "./seasons.ts";

// The Season of a Leave year that starts on the last day of February, by a
// Start date of the 29th (ADR 0104).

describe("A Season from 28 February", () => {
  const season = { from: { day: 28, month: 2 }, to: { day: 30, month: 4 } };

  it("opens once in each Leave year that starts on the last day of February", () => {
    const years = leaveYearsOf({
      leaveYear: { from: "startDate", months: 0 },
      startDate: "2028-02-29",
      carryOvers: [],
    });
    const opens = [];
    let year = leaveYearHolding(years, "2030-06-01");
    for (let count = 0; count < 4; count++) {
      opens.push([year.bounds.start, seasonIn(season, year.bounds)!.firstDay]);
      year = leaveYearAfter(years, year.bounds);
    }
    expect(opens).toEqual([
      ["2030-02-28", "2030-02-28"],
      ["2031-02-28", "2031-02-28"],
      ["2032-02-29", "2032-02-29"],
      ["2033-02-28", "2033-02-28"],
    ]);
  });

  it("opens on the 28th in one that starts on 1 March, leap year or not", () => {
    for (const [start, end, opens] of [
      ["2030-03-01", "2031-02-28", "2031-02-28"],
      ["2031-03-01", "2032-02-29", "2032-02-28"],
    ] as const) {
      expect(seasonIn(season, { start, end })!.firstDay).toBe(opens);
    }
  });
});
