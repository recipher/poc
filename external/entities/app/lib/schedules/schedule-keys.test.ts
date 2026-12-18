import { describe, expect, it } from "vitest";

import { regularCycleOf, sameCycle, scheduleRecordIdOf } from "./schedule-keys";

describe("a Schedule's History record id", () => {
  it("is the Pay group and the period's first day for the Regular cycle", () => {
    expect(
      scheduleRecordIdOf({
        cycle: regularCycleOf("01JPAYGROUP00000000000000"),
        first: "2027-01-01",
      }),
    ).toBe("01JPAYGROUP00000000000000/2027-01-01");
  });
});

describe("two Cycles", () => {
  it("are the same when they're one Pay group's Regular cycle", () => {
    expect(sameCycle(regularCycleOf("A"), regularCycleOf("A"))).toBe(true);
    expect(sameCycle(regularCycleOf("A"), regularCycleOf("B"))).toBe(false);
  });
});
