import { describe, expect, it } from "vitest";

import {
  byStartDateText,
  carriedYearOf,
  carriedYearText,
  leaveYearDatesText,
  leaveYearName,
  leaveYearsText,
} from "./leave-year-names.ts";

const calendar = { start: "2026-01-01", end: "2026-12-31" };
const july = { start: "2026-07-15", end: "2027-07-14" };
/** Cut down, at its end or its start, to part of a calendar year. */
const toFebruary = { start: "2027-01-01", end: "2027-02-28" };
const fromApril = { start: "2026-04-01", end: "2026-12-31" };

describe("naming a Leave year", () => {
  it("gives its dates, on a fixed year too", () => {
    expect([calendar, july, toFebruary].map(leaveYearDatesText)).toEqual([
      "1 Jan 2026 – 31 Dec 2026",
      "15 Jul 2026 – 14 Jul 2027",
      "1 Jan 2027 – 28 Feb 2027",
    ]);
  });

  it("is by its year to the Assistant only from 1 January to 31 December", () => {
    expect([calendar, july, toFebruary, fromApril].map(leaveYearName)).toEqual([
      "2026",
      "15 Jul 2026 – 14 Jul 2027",
      "1 Jan 2027 – 28 Feb 2027",
      "1 Apr 2026 – 31 Dec 2026",
    ]);
  });

  it("says whose Start date one goes by, to the Worker or their Approver", () => {
    expect(
      [false, true].map((to) => byStartDateText("2024-01-15", to)),
    ).toEqual([
      "Your Leave year goes by your Start date, 15 Jan 2024",
      "Their Leave year goes by their Start date, 15 Jan 2024",
    ]);
  });

  it("lists each of those one `:year` names", () => {
    expect(leaveYearsText([july])).toBe("Leave year 15 Jul 2026 – 14 Jul 2027");
    expect(leaveYearsText([calendar, toFebruary])).toBe(
      "Leave years 1 Jan 2026 – 31 Dec 2026 and 1 Jan 2027 – 28 Feb 2027",
    );
  });
});

describe("naming the Leave year days were carried from", () => {
  it("is by its last day, but for one from 1 January to 31 December", () => {
    expect(
      [calendar, july, toFebruary, fromApril].map(carriedYearText),
    ).toEqual([
      "2026",
      "the year to 14 Jul 2027",
      "the year to 28 Feb 2027",
      "the year to 31 Dec 2026",
    ]);
  });

  it("goes by the one its Carry-over closed, or, passing through, the one it came from", () => {
    const carryOver = { yearFirstDay: july.start, yearLastDay: july.end };
    expect(carriedYearOf({}, carryOver)).toEqual(july);
    expect(carriedYearOf({ carriedFrom: july.start }, carryOver)).toEqual(july);
    expect(
      carriedYearOf(
        { carriedFrom: "2025-07-15", carriedTo: "2026-02-28" },
        carryOver,
      ),
    ).toEqual({ start: "2025-07-15", end: "2026-02-28" });
  });
});
