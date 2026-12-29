import { describe, expect, it } from "vitest";

import {
  isoWeekdayNames,
  isoWeekdays,
  isoWeekdayShortNames,
  mondayToFriday,
} from "./working-weeks";

describe("isoWeekdays", () => {
  it("runs from Monday (1) to Sunday (7)", () => {
    expect(isoWeekdays).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(isoWeekdays.map((day) => isoWeekdayNames[day])).toEqual([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ]);
  });

  it("has a short name for each day", () => {
    expect(isoWeekdays.map((day) => isoWeekdayShortNames[day])).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
    ]);
  });
});

describe("mondayToFriday", () => {
  it("is days 1 to 5", () => {
    expect(mondayToFriday).toEqual([1, 2, 3, 4, 5]);
  });
});
