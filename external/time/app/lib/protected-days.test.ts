// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { CarryOver } from "./carry-overs.ts";
import { fillCarryOver, yearUsesOf } from "./protected-days.ts";

// Protected days (ADR 0085): what's left when a Leave year ends is filled
// in order, Protected days passing through, then newly Protected days,
// the longest expiry first, then the ordinary rule up to its cap.

const fiveForThreeMonths = {
  cap: 5,
  expiryMonths: 3,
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
  protectedDays: [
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
