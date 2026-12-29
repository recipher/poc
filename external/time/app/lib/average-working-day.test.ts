import { describe, expect, it } from "vitest";

import { amountIn, averageWorkingDays } from "./average-working-day.ts";

// The average working day (ADR 0086): the Standard day, or the cycle's
// total length ÷ its worked days where a Working pattern is in force; an
// amount in the other unit converted at it, rounded up, to a minute in
// hours and a half day in days.

const monToThu = {
  from: "2027-03-01",
  weeks: 1,
  minutes: [450, 450, 450, 450, 0, 0, 0],
};
// 48h over 7 days worked a fortnight: 411 3/7 minutes a day.
const fortnight = {
  from: "2027-06-01",
  weeks: 2,
  minutes: [480, 480, 480, 480, 480, 0, 0, 240, 240, 0, 0, 0, 0, 0],
};

describe("the average working day", () => {
  const averageOn = averageWorkingDays([monToThu, fortnight], 480);

  it("is the Standard day before any Working pattern", () => {
    expect(amountIn(2, "days", "hours", averageOn("2027-02-28"))).toBe(960);
  });

  it("is the cycle's total over its worked days under one", () => {
    expect(amountIn(2, "days", "hours", averageOn("2027-03-01"))).toBe(900);
    expect(amountIn(1, "days", "hours", averageOn("2027-07-01"))).toBe(412);
  });
});

describe("converting an amount", () => {
  const standard = averageWorkingDays([], 450)("2027-01-01");

  it("rounds days into hours up to a minute", () => {
    expect(amountIn(1.5, "days", "hours", standard)).toBe(675);
    expect(
      amountIn(
        1,
        "days",
        "hours",
        averageWorkingDays([fortnight], 480)("2027-06-01"),
      ),
    ).toBe(412);
  });

  it("rounds hours into days up to a half day, exactly at a whole number", () => {
    expect(amountIn(900, "hours", "days", standard)).toBe(2);
    expect(amountIn(901, "hours", "days", standard)).toBe(2.5);
    expect(
      amountIn(
        2880,
        "hours",
        "days",
        averageWorkingDays([fortnight], 480)("2027-06-01"),
      ),
    ).toBe(7);
  });

  it("rounds a negative amount up, towards nothing", () => {
    expect(amountIn(-901, "hours", "days", standard)).toBe(-2);
  });

  it("leaves an amount in the same unit alone", () => {
    expect(amountIn(3.5, "days", "days", standard)).toBe(3.5);
  });
});

describe("converting to and from calendar days", () => {
  const fiveDays = averageWorkingDays([], 450)("2027-01-01");
  const sixDays = averageWorkingDays([], 450, 6)("2027-01-01");
  const averageOn = averageWorkingDays([monToThu], 480)("2027-03-01");

  it("takes seven for the Worker's days a week, rounded up to a whole day", () => {
    expect(amountIn(5, "days", "calendarDays", fiveDays)).toBe(7);
    expect(amountIn(3, "days", "calendarDays", fiveDays)).toBe(5);
    expect(amountIn(6, "days", "calendarDays", sixDays)).toBe(7);
    // Four days a week under the pattern.
    expect(amountIn(4, "days", "calendarDays", averageOn)).toBe(7);
  });

  it("goes back into days, and hours at the average day, rounded up", () => {
    expect(amountIn(7, "calendarDays", "days", fiveDays)).toBe(5);
    expect(amountIn(30, "calendarDays", "days", fiveDays)).toBe(21.5);
    expect(amountIn(7, "calendarDays", "hours", fiveDays)).toBe(2250);
  });

  it("takes six where the Day count leaves the rest day out", () => {
    const withoutSundays = {
      unit: "calendarDays",
      dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
    } as const;
    const threeDays = averageWorkingDays([], 450, 3)("2027-01-01");
    // 2 × 6/5 is 2.4, and 2 × 6/3 is 4, where seven gives 3 and 5.
    expect(amountIn(2, "days", withoutSundays, fiveDays)).toBe(3);
    expect(amountIn(2, "days", withoutSundays, threeDays)).toBe(4);
    expect(amountIn(2, "days", "calendarDays", threeDays)).toBe(5);
    expect(amountIn(5, "days", withoutSundays, fiveDays)).toBe(6);
    expect(amountIn(6, withoutSundays, "days", fiveDays)).toBe(5);
    // A week stays a week when the Day count alone changes.
    expect(amountIn(7, "calendarDays", withoutSundays, fiveDays)).toBe(6);
    expect(amountIn(6, withoutSundays, "calendarDays", fiveDays)).toBe(7);
  });
});
