// @vitest-environment node
import { describe, expect, it } from "vitest";

import { employedFrom, monthlyAccrualOf } from "./accrual.ts";

// Accrual in a Leave year a day over twelve months from its first day, as
// one by a Start date of 29 February can be (ADR 0104).

describe("Accrual's twelfth month", () => {
  const bounds = { start: "2031-02-28", end: "2032-02-28" };
  const accrued = (firstDay: string, lastDay: string) =>
    monthlyAccrualOf({
      bounds,
      allowance: 24,
      total: 24,
      from: bounds.start,
      to: bounds.end,
      periods: [{ from: bounds.start, to: bounds.end, ratio: 1 }],
      paused: {
        by: ["unpaid"],
        pieces: [
          {
            typeId: "unpaid",
            typeName: "Unpaid leave",
            state: "approved",
            firstDay,
            lastDay,
            startsAfternoon: false,
            endsMorning: false,
          },
        ],
      },
    });

  it("runs to the Leave year's last day, so one paused then takes its part off", () => {
    // 28 January to 28 February: 32 days, 2 days earned.
    expect(accrued("2032-02-28", "2032-02-28").paused!.cut).toBeCloseTo(2 / 32);
    expect(accrued("2032-01-28", "2032-02-28").paused!.cut).toBeCloseTo(2);
    expect(accrued(bounds.start, bounds.end).paused!.cut).toBeCloseTo(24);
  });
});

describe("The first day a Leave year counts", () => {
  const whole = { start: "2026-04-01", end: "2027-03-31" };
  const cutDown = {
    bounds: { start: "2027-01-01", end: "2027-03-31" },
    cutFrom: whole,
  };
  const sixMonths = { length: 6, unit: "months" } as const;
  const earnsNothing = { ...sixMonths, variant: "nothingUntilEnd" } as const;

  it("is its own, for no reason, where they're employed by then", () => {
    expect(employedFrom("2026-04-01", null, { bounds: whole })).toEqual({
      day: "2026-04-01",
      reason: undefined,
    });
  });

  it("is late by the Start date, or a Waiting period that earns nothing", () => {
    const from = (waitingPeriod: Parameters<typeof employedFrom>[1]) =>
      employedFrom("2026-07-01", waitingPeriod, { bounds: whole });
    expect(from(null)).toEqual({ day: "2026-07-01", reason: "startDate" });
    expect(from(earnsNothing)).toEqual({
      day: "2027-01-01",
      reason: "waitingPeriod",
    });
    expect(from({ ...sixMonths, variant: "creditedAtEnd" })).toEqual({
      day: "2026-07-01",
      reason: "startDate",
    });
  });

  it("is late as it was cut down, unless they're employed only later", () => {
    expect(employedFrom("2026-05-01", earnsNothing, cutDown)).toEqual({
      day: "2027-01-01",
      reason: "cutDown",
    });
    expect(employedFrom("2027-02-01", null, cutDown)).toEqual({
      day: "2027-02-01",
      reason: "startDate",
    });
  });
});
