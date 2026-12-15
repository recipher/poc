import { describe, expect, it } from "vitest";

import { countedText, weeksAndDaysOf } from "./units.ts";

describe("an amount counted for an Arrival", () => {
  it("reads in weeks and days for leave counted in weeks, never rounded", () => {
    expect(countedText(12, "weeks")).toBe("1 week 5 days");
    expect(countedText(14, "weeks")).toBe("2 weeks");
    expect(countedText(1, "weeks")).toBe("1 day");
    expect(countedText(364, "weeks")).toBe("52 weeks");
    expect(countedText(-9, "weeks")).toBe("1 week 2 days");
  });

  it("reads nothing in weeks as weeks", () => {
    expect(countedText(0, "weeks")).toBe("0 weeks");
    expect(countedText(0, "days")).toBe("0 days");
  });

  it("reads in days for leave counted in Working days, halves included", () => {
    expect(countedText(10, "days")).toBe("10 days");
    expect(countedText(1, "days")).toBe("1 day");
    expect(countedText(2.5, "days")).toBe("2.5 days");
  });
});

describe("weeks and days as typed", () => {
  it("reads them as days, either left blank as none", () => {
    expect(weeksAndDaysOf("2", "3", true)).toBe(17);
    expect(weeksAndDaysOf("", " ", true)).toBe(0);
    expect(weeksAndDaysOf(undefined, "-4", true)).toBe(-4);
    expect(weeksAndDaysOf("-1", "-2", true)).toBe(-9);
  });

  it("takes half days only where they may be", () => {
    expect(weeksAndDaysOf("", "1.5", false)).toBe(1.5);
    expect(weeksAndDaysOf("", "1.5", true)).toBeUndefined();
    expect(weeksAndDaysOf("", "1.25", false)).toBeUndefined();
  });

  it("takes nothing that isn't a number, part weeks, or two signs", () => {
    expect(weeksAndDaysOf("two", "", true)).toBeUndefined();
    expect(weeksAndDaysOf("1.5", "", true)).toBeUndefined();
    expect(weeksAndDaysOf("1", "-2", true)).toBeUndefined();
  });
});
