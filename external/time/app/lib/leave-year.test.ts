// @vitest-environment node
import { describe, expect, it } from "vitest";

import { leaveYearBounds, leaveYearOn, yearOf } from "./leave-year.ts";

// A Leave year's bounds and `:year` (#683): `:year` is the calendar year a
// Leave year starts in.

const january = { day: 1, month: 1 };
const april6 = { day: 6, month: 4 };

describe("A Leave year's bounds", () => {
  it("run from 1 January to 31 December when it starts on 1 January", () => {
    expect(leaveYearBounds(january, 2026)).toEqual({
      start: "2026-01-01",
      end: "2026-12-31",
    });
  });

  it("run to the day before the next one starts, into the next calendar year", () => {
    expect(leaveYearBounds(april6, 2026)).toEqual({
      start: "2026-04-06",
      end: "2027-04-05",
    });
  });

  it("end on 29 February when the next starts on 1 March of a leap year", () => {
    expect(leaveYearBounds({ day: 1, month: 3 }, 2027)).toEqual({
      start: "2027-03-01",
      end: "2028-02-29",
    });
  });
});

describe("The Leave year a day falls in", () => {
  it("is the calendar year's own when it starts on 1 January", () => {
    expect(leaveYearOn(january, "2026-01-01")).toBe(2026);
    expect(leaveYearOn(january, "2026-12-31")).toBe(2026);
  });

  it("starts in the calendar year before for a day before the start", () => {
    expect(leaveYearOn(april6, "2026-04-05")).toBe(2025);
  });

  it("starts in the day's calendar year from the start on", () => {
    expect(leaveYearOn(april6, "2026-04-06")).toBe(2026);
    expect(leaveYearOn(april6, "2026-12-31")).toBe(2026);
  });
});

describe("`:year`", () => {
  it("is the Leave year today falls in when not given", () => {
    expect(yearOf(undefined, april6, "2026-02-01")).toBe(2025);
  });

  it("is the year given, whatever today is", () => {
    expect(yearOf("2031", april6, "2026-02-01")).toBe(2031);
  });

  it("is nothing for anything but a four-digit year", () => {
    for (const param of ["26", "twenty", "2026x", "02026", "-202", "0999"]) {
      expect(yearOf(param, january, "2026-02-01")).toBeUndefined();
    }
  });
});
