import { describe, expect, it } from "vitest";

import { conversionText, convertedAmount } from "./conversions.ts";

const standardDay = 480;

describe("an amount restated in calendar days", () => {
  it("is five Working days to every seven, in whole days", () => {
    expect(convertedAmount(5, "days", "calendarDays", standardDay)).toBe(7);
    expect(convertedAmount(3, "days", "calendarDays", standardDay)).toBe(5);
    expect(convertedAmount(2400, "hours", "calendarDays", standardDay)).toBe(7);
    expect(convertedAmount(2, "weeks", "calendarDays", standardDay)).toBe(14);
    expect(convertedAmount(14, "calendarDays", "days", standardDay)).toBe(10);
    expect(convertedAmount(15, "calendarDays", "weeks", standardDay)).toBe(3);
    expect(convertedAmount(7, "calendarDays", "hours", standardDay)).toBe(2400);
  });

  it("says how", () => {
    expect(conversionText(5, "days", "calendarDays", standardDay)).toBe(
      "at five Working days in seven",
    );
    expect(conversionText(2, "weeks", "calendarDays", standardDay)).toBe(
      "seven calendar days to a week",
    );
    expect(conversionText(7, "calendarDays", "hours", standardDay)).toBe(
      "at five Working days in seven, 8h a day",
    );
  });
});
