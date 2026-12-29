// @vitest-environment node
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";
import { describe, expect, it } from "vitest";

import type { CarryOver } from "./carry-overs.ts";
import type { DayCount } from "./day-counts.ts";
import type { CarryOverRule } from "./policies.ts";
import {
  calendarDaysCovered,
  fillCarryOver,
  yearUsesOf,
} from "./protected-days.ts";

// Protected days (ADR 0085): what's left when a Leave year ends is filled
// in order, Protected days passing through, then newly Protected days,
// the longest expiry first, then the ordinary rule up to its cap.

const fiveForThreeMonths: CarryOverRule = {
  tiers: [{ cap: 5, expiryMonths: 3 }],
  deficitCarries: true,
  protectedBy: [],
};
const anchor = "2027-01-01";
const passing = {
  protectorTypeId: "maternity",
  protectorName: "Maternity leave",
  expiryMonths: 18,
  useBy: "2028-06-30",
  remindedAt: null,
  unused: 8,
};
const protectors = [
  {
    typeId: "maternity",
    name: "Maternity leave",
    expiryMonths: 12,
    covered: 20,
    coveredInWeeks: 15,
  },
  {
    typeId: "sickness",
    name: "Sickness",
    expiryMonths: null,
    covered: 4,
    coveredInWeeks: 0,
  },
];

describe("Filling what's left", () => {
  it("fills Protected days passing through, then newly Protected days by longest expiry, then the ordinary rule up to its cap", () => {
    const filled = fillCarryOver({
      left: 40,
      rule: fiveForThreeMonths,
      anchor,
      employed: true,
      passing: [passing],
      protectors,
    });

    expect(filled.days).toBe(5);
    expect(filled.parts).toEqual([
      {
        protectorTypeId: "maternity",
        protectorName: "Maternity leave",
        passing: true,
        expiryMonths: 18,
        useBy: "2028-06-30",
        days: 8,
        remindedAt: null,
      },
      {
        protectorTypeId: "sickness",
        protectorName: "Sickness",
        passing: false,
        expiryMonths: null,
        useBy: null,
        covered: 4,
        coveredInWeeks: 0,
        days: 4,
        remindedAt: null,
      },
      {
        protectorTypeId: "maternity",
        protectorName: "Maternity leave",
        passing: false,
        expiryMonths: 12,
        useBy: "2027-12-31",
        covered: 20,
        coveredInWeeks: 15,
        days: 20,
        remindedAt: null,
      },
    ]);
  });

  it("keeps no more than is left, in order, leaving the ordinary rule nothing", () => {
    const filled = fillCarryOver({
      left: 30,
      rule: fiveForThreeMonths,
      anchor,
      employed: true,
      passing: [passing],
      protectors,
    });

    expect(filled.parts.map(({ days }) => days)).toEqual([8, 4, 18]);
    expect(filled.days).toBe(0);
  });

  it("protects nothing from a deficit, which carries by the ordinary rule, but keeps a part for each protecting Type", () => {
    const filled = fillCarryOver({
      left: -3,
      rule: fiveForThreeMonths,
      anchor,
      employed: true,
      passing: [passing],
      protectors,
    });

    expect(filled.parts.map(({ days }) => days)).toEqual([0, 0, 0]);
    expect(filled.days).toBe(-3);
  });

  it("carries nothing for a Worker not employed on the anchor day", () => {
    const filled = fillCarryOver({
      left: 40,
      rule: fiveForThreeMonths,
      anchor,
      employed: false,
      passing: [passing],
      protectors,
    });

    expect(filled.parts.map(({ days }) => days)).toEqual([0, 0, 0]);
    expect(filled.days).toBe(0);
  });
});

const year = { start: "2027-01-01", end: "2027-12-31" };
const carryOver: CarryOver = {
  id: "c1",
  typeId: "annual",
  yearFirstDay: "2026-01-01",
  yearLastDay: "2026-12-31",
  anchor: "2027-01-01",
  rule: fiveForThreeMonths,
  allowance: 25,
  leftOver: 40,
  days: 5,
  parts: [
    {
      protectorTypeId: "sickness",
      protectorName: "Sickness",
      passing: true,
      expiryMonths: 14,
      useBy: "2027-02-28",
      days: 4,
      remindedAt: null,
    },
    {
      protectorTypeId: "maternity",
      protectorName: "Maternity leave",
      passing: false,
      expiryMonths: 18,
      useBy: "2028-06-30",
      covered: 20,
      coveredInWeeks: 20,
      days: 10,
      remindedAt: null,
    },
  ],
};
/** `count` whole days of Standing Time off from `first`, a day each. */
const daysFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, index) => {
    const date = new Date(`${first}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    return {
      typeId: "annual",
      date: date.toISOString().slice(0, 10),
      amount: 1,
    };
  });

describe("Using a Leave year's carried days", () => {
  it("uses first what lapses soonest by the year's end, then the year's own, then Protected days that outlast it", () => {
    const { uses, partUses } = yearUsesOf({
      carryOvers: [carryOver],
      own: 25,
      days: [...daysFrom("2027-02-01", 10), ...daysFrom("2027-06-01", 25)],
      bounds: year,
      today: "2027-07-01",
    });

    expect(uses).toEqual([
      {
        expiryDate: "2027-03-31",
        used: 5,
        unused: 0,
        expired: true,
        lapse: 0,
      },
    ]);
    expect(partUses).toEqual([
      [
        {
          expiryDate: "2027-02-28",
          used: 4,
          unused: 0,
          expired: true,
          lapse: 0,
        },
        {
          expiryDate: "2028-06-30",
          used: 1,
          unused: 9,
          expired: false,
          lapse: 0,
        },
      ],
    ]);
  });

  it("lapses what's unused of a part past its date, though the year's own is untouched", () => {
    const { uses, partUses } = yearUsesOf({
      carryOvers: [carryOver],
      own: 25,
      days: daysFrom("2027-02-01", 2),
      bounds: year,
      today: "2027-04-01",
    });

    expect(uses[0]).toMatchObject({ used: 0, unused: 5, lapse: 5 });
    expect(partUses[0]![0]).toMatchObject({ used: 2, unused: 2, lapse: 2 });
    expect(partUses[0]![1]).toMatchObject({ used: 0, unused: 10, lapse: 0 });
  });
});

// Days carried by the ordinary rule that outlast the next Leave year pass
// through as parts with no protecting Type (ADR 0088), each with the year
// it came from.
const carriedPart = (carriedFrom: string, useBy: string, unused: number) => ({
  protectorTypeId: null,
  protectorName: null,
  carriedFrom,
  expiryMonths: 24,
  useBy,
  remindedAt: null,
  unused,
});

describe("Filling with days carried that pass through", () => {
  it("fills the passing parts first, latest use-by first, the oldest year first and days carried by the ordinary rule first on a tie, then the Tier", () => {
    const filled = fillCarryOver({
      left: 40,
      rule: fiveForThreeMonths,
      anchor,
      employed: true,
      passing: [
        { ...passing, carriedFrom: "2026-01-01" },
        carriedPart("2026-01-01", "2028-06-30", 3),
        carriedPart("2025-01-01", "2028-06-30", 2),
        carriedPart("2025-01-01", "2027-12-31", 6),
      ],
      protectors: [],
    });

    expect(
      filled.parts.map(({ protectorTypeId, carriedFrom, useBy, days }) => ({
        protectorTypeId,
        carriedFrom,
        useBy,
        days,
      })),
    ).toEqual([
      {
        protectorTypeId: null,
        carriedFrom: "2025-01-01",
        useBy: "2028-06-30",
        days: 2,
      },
      {
        protectorTypeId: null,
        carriedFrom: "2026-01-01",
        useBy: "2028-06-30",
        days: 3,
      },
      {
        protectorTypeId: "maternity",
        carriedFrom: "2026-01-01",
        useBy: "2028-06-30",
        days: 8,
      },
      {
        protectorTypeId: null,
        carriedFrom: "2025-01-01",
        useBy: "2027-12-31",
        days: 6,
      },
    ]);
    expect(filled.days).toBe(5);
  });

  it("fills none from a deficit, nor for a Worker not employed on the anchor day", () => {
    const fill = (left: number, employed: boolean) =>
      fillCarryOver({
        left,
        rule: fiveForThreeMonths,
        anchor,
        employed,
        passing: [carriedPart("2026-01-01", "2028-06-30", 3)],
        protectors: [],
      });

    expect(fill(-3, true).parts.map(({ days }) => days)).toEqual([0]);
    expect(fill(40, false).parts.map(({ days }) => days)).toEqual([0]);
  });
});

describe("Using days carried from several years", () => {
  /** A part of days carried by the ordinary rule into `carryOver`. */
  const part = (carriedFrom: string, useBy: string, days: number) => ({
    protectorTypeId: null,
    protectorName: null,
    carriedFrom,
    passing: true,
    expiryMonths: 24,
    useBy,
    days,
    remindedAt: null,
  });
  const into2027: CarryOver = {
    ...carryOver,
    rule: { ...fiveForThreeMonths, tiers: [{ cap: 5, expiryMonths: 24 }] },
    days: 4,
    parts: [
      part("2024-01-01", "2028-12-31", 3),
      part("2025-01-01", "2027-12-31", 2),
      part("2025-01-01", "2028-12-31", 3),
    ],
  };

  it("uses those lapsing in the year, then the year's own, then those outlasting it, soonest first, the oldest year first on a tie", () => {
    const { uses, partUses } = yearUsesOf({
      carryOvers: [into2027],
      own: 25,
      days: daysFrom("2027-02-01", 30),
      bounds: year,
      today: "2028-01-01",
    });

    // 2 lapsing first, then 25 of the year's own, then 3: all of 2024's.
    expect(partUses[0]!.map(({ used, lapse }) => ({ used, lapse }))).toEqual([
      { used: 3, lapse: 0 },
      { used: 2, lapse: 0 },
      { used: 0, lapse: 0 },
    ]);
    expect(uses[0]).toMatchObject({ used: 0, unused: 4, lapse: 0 });
  });
});

describe("the calendar days a protecting Type covered", () => {
  const bounds = { start: "2026-01-01", end: "2026-12-31" };
  const off = (typeId: string, firstDay: string, lastDay: string | null) => ({
    typeId,
    firstDay,
    lastDay,
    startsAfternoon: false,
    endsMorning: false,
  });

  it("are Open Absence's so far, less the Time off it runs into", () => {
    const pieces = [
      off("sickness", "2026-06-01", null),
      // A Friday to a Monday of it.
      off("annual", "2026-06-12", "2026-06-15"),
    ];

    expect(calendarDaysCovered("sickness", bounds, pieces, "2026-06-20")).toBe(
      16,
    );
  });

  it("add Half days up before rounding up to a whole day", () => {
    const half = (day: string) => ({
      ...off("sickness", day, day),
      endsMorning: true,
    });

    expect(
      calendarDaysCovered(
        "sickness",
        bounds,
        [half("2026-06-01"), half("2026-06-02"), half("2026-06-03")],
        "2026-12-31",
      ),
    ).toBe(2);
  });

  it("leave out what the protected Type's Day count does, a Half day of it too", () => {
    const calendar = {
      workingWeek: [1, 2, 3, 4, 5] as IsoWeekday[],
      holidays: { "2026-06-10": "Midsummer" },
      closures: {},
      workedHolidays: {},
      floatingHolidays: {},
    };
    // Friday 5 to Sunday 14 June: ten days, two of them Sundays.
    const pieces = [off("sickness", "2026-06-05", "2026-06-14")];
    const covered = (dayCount: DayCount, of = pieces) =>
      calendarDaysCovered("sickness", bounds, of, "2026-12-31", {
        dayCount,
        calendar,
      });

    expect(covered({ days: "every" })).toBe(10);
    expect(covered({ days: "exceptHolidays" })).toBe(9);
    expect(covered({ days: "exceptHolidaysAndRestDay", restDay: 7 })).toBe(7);
    // The Sunday it ends in the morning of isn't there to halve.
    expect(
      covered({ days: "exceptHolidaysAndRestDay", restDay: 7 }, [
        { ...off("sickness", "2026-06-12", "2026-06-14"), endsMorning: true },
      ]),
    ).toBe(2);
  });
});
