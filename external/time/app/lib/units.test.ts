import { describe, expect, it } from "vitest";

import { hoursText, lengthInWords } from "./policies.ts";
import { countedText, hoursAndMinutesOf, weeksAndDaysOf } from "./units.ts";

describe("an amount counted for an Arrival", () => {
  it("reads in weeks and days for leave counted in weeks, never rounded", () => {
    expect(countedText(12, "weeks")).toBe("1 week 5 days");
    expect(countedText(14, "weeks")).toBe("2 weeks");
    expect(countedText(1, "weeks")).toBe("1 day");
    expect(countedText(364, "weeks")).toBe("52 weeks");
    expect(countedText(-9, "weeks")).toBe("1 week 2 days");
  });

  it("says calendar days are calendar days, never as weeks", () => {
    expect(countedText(15, "calendarDays")).toBe("15 calendar days");
    expect(countedText(1, "calendarDays")).toBe("1 calendar day");
    expect(countedText(-2, "calendarDays")).toBe("2 calendar days");
    expect(countedText(0, "calendarDays")).toBe("0 calendar days");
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

describe("an amount in hours", () => {
  it("reads in hours and minutes, the minutes only where there are any", () => {
    expect(hoursText(74 * 60 + 19)).toBe("74h 19m");
    expect(hoursText(240)).toBe("4h");
    expect(hoursText(45)).toBe("45m");
    expect(hoursText(0)).toBe("0h");
  });

  it("reads below nothing with a minus sign", () => {
    expect(hoursText(-(3 * 60 + 15))).toBe("−3h 15m");
  });

  it("reads as counted for an Arrival in hours, its size only", () => {
    expect(countedText(-(37 * 60 + 30), "hours")).toBe("37h 30m");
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

describe("hours and minutes as typed", () => {
  it("reads both signed alike as whole minutes", () => {
    expect(hoursAndMinutesOf("1", "30")).toBe(90);
    expect(hoursAndMinutesOf("-1", "-30")).toBe(-90);
    expect(hoursAndMinutesOf("", "-45")).toBe(-45);
    expect(hoursAndMinutesOf("", "")).toBe(0);
  });

  it("reads nothing from parts of a minute, 60 minutes or more, or mixed signs", () => {
    expect(hoursAndMinutesOf("1.5", "")).toBeUndefined();
    expect(hoursAndMinutesOf("1", "60")).toBeUndefined();
    expect(hoursAndMinutesOf("1", "-30")).toBeUndefined();
  });
});

describe("a day's length in words", () => {
  it.each([
    [480, "8 hours"],
    [450, "7 hours 30 minutes"],
    [61, "1 hour 1 minute"],
    [45, "45 minutes"],
  ])("writes %d minutes as %s", (minutes, words) => {
    expect(lengthInWords(minutes)).toBe(words);
  });
});
