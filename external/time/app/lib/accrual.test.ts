// @vitest-environment node
import { describe, expect, it } from "vitest";

import { monthlyAccrualOf } from "./accrual.ts";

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
