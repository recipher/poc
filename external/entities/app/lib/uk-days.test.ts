import { describe, expect, it } from "vitest";

import { daysAfter, monthsAfter, todayInUk } from "./uk-days";

describe("todayInUk", () => {
  it.each([
    ["2026-12-28T00:10:00Z", "2026-12-28"],
    ["2026-12-27T23:59:00Z", "2026-12-27"],
    // British Summer Time is an hour ahead of UTC.
    ["2026-06-27T23:10:00Z", "2026-06-28"],
  ])("at %s is %s", (at, day) => {
    expect(todayInUk(new Date(at))).toBe(day);
  });
});

describe("monthsAfter", () => {
  it.each([
    ["2026-12-27", "2027-06-27"],
    ["2026-08-31", "2027-02-28"],
    ["2027-08-31", "2028-02-29"],
    ["2026-07-01", "2027-01-01"],
  ])("6 months after %s is %s", (from, to) => {
    expect(monthsAfter(from, 6)).toBe(to);
  });
});

describe("daysAfter", () => {
  it("goes into the next month and year", () => {
    expect(daysAfter("2026-12-28", 14)).toBe("2027-01-11");
  });
});
