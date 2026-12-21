import { describe, expect, it } from "vitest";

import {
  dayMonthText,
  datesText,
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
