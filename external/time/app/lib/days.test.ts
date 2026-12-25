import { describe, expect, it } from "vitest";

import {
  dayMonthText,
  datesText,
  dayBesideText,
  shortDayText,
  shortMonthText,
  weekdayShortText,
} from "./days";

describe("September in short", () => {
  it("writes Sep, as a Season does", () => {
    expect(shortMonthText("2026-09-14")).toBe("Sep");
    expect(dayMonthText("2026-09-14")).toBe("14 Sep");
    expect(shortDayText("2026-09-14")).toBe("14 Sep 2026");
    expect(weekdayShortText("2026-09-14")).toBe("Mon 14 Sep");
    expect(datesText("2026-09-07", "2026-09-25")).toBe("7–25 Sep");
    expect(datesText("2026-08-28", "2026-09-04")).toBe("28 Aug – 4 Sep");
  });
});

describe("A day beside a Leave year", () => {
  it("has its year where the Leave year could put it in either of two, or it's after its end", () => {
    const calendarYear = { start: "2026-01-01", end: "2026-12-31" };
    expect(dayBesideText("2026-05-07", calendarYear)).toBe("7 May");
    expect(dayBesideText("2027-05-07", calendarYear)).toBe("7 May 2027");
    const across = { start: "2026-06-15", end: "2027-06-14" };
    expect(dayBesideText("2027-05-07", across)).toBe("7 May 2027");
  });
});
