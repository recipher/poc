import { describe, expect, it } from "vitest";

import {
  breaksOf,
  durationText,
  expectedOf,
  inOrder,
  isCorrection,
  isClockTime,
  minutesWorked,
  mondayOf,
  stretchesProblem,
  stretchText,
  totalWorked,
} from "./timesheet";

const stretch = (start: string, end: string) => ({ start, end });

describe("a day's Expected", () => {
  const off = (morning: boolean, afternoon: boolean) => ({
    morning,
    afternoon,
  });

  it("is the day's length with no Time off on it", () => {
    expect(expectedOf(451, off(false, false))).toBe(451);
  });

  it("is the half left by a Half day off, the morning taking any odd minute", () => {
    expect(expectedOf(451, off(true, false))).toBe(225);
    expect(expectedOf(451, off(false, true))).toBe(226);
  });

  it("is nothing with both halves off, or on a day with no length", () => {
    expect(expectedOf(451, off(true, true))).toBeNull();
    expect(expectedOf(0, off(false, false))).toBeNull();
  });
});

describe("a clock time", () => {
  it("is HH:MM, from 00:00 to 23:59", () => {
    for (const time of ["00:00", "09:05", "23:59"]) {
      expect(isClockTime(time)).toBe(true);
    }
    for (const time of ["9:00", "24:00", "12:60", "", "noon", "09:00:00"]) {
      expect(isClockTime(time)).toBe(false);
    }
  });
});

describe("a Stretch's time worked", () => {
  it("is the wall-clock difference from its start to its end", () => {
    expect(minutesWorked(stretch("09:00", "17:30"))).toBe(510);
  });

  it("runs into the next day when its end is before its start", () => {
    expect(minutesWorked(stretch("22:00", "06:00"))).toBe(480);
  });

  it("is a whole day when its end is its start", () => {
    expect(minutesWorked(stretch("08:00", "08:00"))).toBe(1440);
  });

  it("is said with the next day's end marked (+1)", () => {
    expect(stretchText(stretch("09:00", "17:30"))).toBe("09:00–17:30");
    expect(stretchText(stretch("22:00", "06:00"))).toBe("22:00–06:00 (+1)");
  });
});

describe("a day's total", () => {
  it("adds up its Stretches, a night shift's hours after midnight included", () => {
    expect(
      totalWorked([stretch("09:00", "12:30"), stretch("13:15", "17:30")]),
    ).toBe(465);
    expect(
      totalWorked([stretch("18:00", "20:00"), stretch("22:00", "02:00")]),
    ).toBe(360);
    expect(totalWorked([])).toBe(0);
  });

  it("is said in hours and minutes", () => {
    expect(durationText(465)).toBe("7h 45m");
    expect(durationText(480)).toBe("8h");
    expect(durationText(45)).toBe("45m");
    expect(durationText(0)).toBe("0h");
  });
});

describe("the Breaks between Stretches", () => {
  it("are the gaps from each Stretch's end to the next one's start", () => {
    expect(
      breaksOf([
        stretch("09:00", "12:30"),
        stretch("13:15", "17:00"),
        stretch("17:00", "19:00"),
      ]),
    ).toEqual([45, 0]);
  });

  it("run past midnight after a Stretch that ends there", () => {
    expect(
      breaksOf([stretch("18:00", "23:30"), stretch("23:45", "02:00")]),
    ).toEqual([15]);
  });

  it("are overlaps where the next Stretch starts before the last ends", () => {
    expect(
      breaksOf([stretch("09:00", "13:00"), stretch("12:00", "17:00")]),
    ).toEqual(["overlaps"]);
    expect(
      breaksOf([stretch("20:00", "02:00"), stretch("21:00", "22:00")]),
    ).toEqual(["overlaps"]);
  });

  it("are none for one Stretch or none", () => {
    expect(breaksOf([stretch("09:00", "17:00")])).toEqual([]);
    expect(breaksOf([])).toEqual([]);
  });
});

describe("a day's Stretches' problem", () => {
  const date = "2026-06-10";

  it("is none for Stretches that neither overlap nor last a day", () => {
    expect(
      stretchesProblem(date, [
        stretch("09:00", "12:30"),
        stretch("12:30", "17:00"),
      ]),
    ).toBeUndefined();
  });

  it("is a Stretch of 24 hours or more", () => {
    expect(stretchesProblem(date, [stretch("08:00", "08:00")])).toBe("tooLong");
    expect(stretchesProblem(date, [stretch("08:00", "07:59")])).toBeUndefined();
  });

  it("is two of the day's Stretches overlapping, in any order", () => {
    expect(
      stretchesProblem(date, [
        stretch("13:00", "17:00"),
        stretch("09:00", "13:30"),
      ]),
    ).toBe("overlaps");
    expect(
      stretchesProblem(date, [
        stretch("22:00", "06:00"),
        stretch("23:00", "23:30"),
      ]),
    ).toBe("overlaps");
  });

  it("is overlapping the day before's Stretch that runs past midnight", () => {
    const dayBefore = {
      date: "2026-06-09",
      stretches: [stretch("22:00", "06:00")],
    };
    expect(
      stretchesProblem(date, [stretch("05:30", "09:00")], [dayBefore]),
    ).toBe("overlaps");
    expect(
      stretchesProblem(date, [stretch("06:00", "09:00")], [dayBefore]),
    ).toBeUndefined();
  });

  it("is running past midnight into the next day's Stretch", () => {
    const dayAfter = {
      date: "2026-06-11",
      stretches: [stretch("01:00", "05:00")],
    };
    expect(
      stretchesProblem(date, [stretch("21:00", "02:00")], [dayAfter]),
    ).toBe("overlaps");
    expect(
      stretchesProblem(date, [stretch("21:00", "01:00")], [dayAfter]),
    ).toBeUndefined();
  });
});

describe("a day's Stretches in order", () => {
  it("are by their starts, whatever order they were entered in", () => {
    expect(
      inOrder([stretch("13:00", "17:00"), stretch("09:00", "12:00")]),
    ).toEqual([stretch("09:00", "12:00"), stretch("13:00", "17:00")]);
    expect(
      breaksOf([stretch("13:00", "17:00"), stretch("09:00", "12:00")]),
    ).toEqual([60]);
  });
});

describe("a week", () => {
  it("starts on the Monday", () => {
    expect(mondayOf("2026-06-10")).toBe("2026-06-08");
    expect(mondayOf("2026-06-08")).toBe("2026-06-08");
    expect(mondayOf("2026-06-14")).toBe("2026-06-08");
  });
});

describe("a Correction (ADR 0080)", () => {
  const recorded = { stretches: [stretch("09:00", "17:00")], notWorked: false };
  const empty = { stretches: [], notWorked: false };

  it("is a change to a recorded day from 12:00 UTC the day after", () => {
    expect(
      isCorrection("2026-06-01", recorded, new Date("2026-06-02T12:00:00Z")),
    ).toBe(true);
    expect(
      isCorrection(
        "2026-06-01",
        { stretches: [], notWorked: true },
        new Date("2026-07-30T08:00:00Z"),
      ),
    ).toBe(true);
  });

  it("isn't before that line", () => {
    expect(
      isCorrection("2026-06-01", recorded, new Date("2026-06-02T11:59:59Z")),
    ).toBe(false);
  });

  it("isn't a first record, however late", () => {
    expect(
      isCorrection("2026-06-01", empty, new Date("2026-09-01T12:00:00Z")),
    ).toBe(false);
  });
});
