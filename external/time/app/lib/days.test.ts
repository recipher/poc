import { describe, expect, it } from "vitest";

import { dayBesideText } from "./days";

describe("A day beside a Leave year", () => {
  it("has its year where the Leave year could put it in either of two, or it's after its end", () => {
    const calendarYear = { start: "2026-01-01", end: "2026-12-31" };
    expect(dayBesideText("2026-05-07", calendarYear)).toBe("7 May");
    expect(dayBesideText("2027-05-07", calendarYear)).toBe("7 May 2027");
    const across = { start: "2026-06-15", end: "2027-06-14" };
    expect(dayBesideText("2027-05-07", across)).toBe("7 May 2027");
  });
});
