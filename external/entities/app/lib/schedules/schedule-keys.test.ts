import { describe, expect, it } from "vitest";

import {
  cycleScheduleKeyOf,
  offCycleKeyOf,
  offCycleScheduleKeyOf,
  regularCycleOf,
  sameCycle,
  scheduleKeyOf,
  scheduleRecordIdOf,
  supplementaryCycleKeyOf,
} from "./schedule-keys";

describe("a Schedule's History record id", () => {
  it("is the Pay group and the period's first day for the Regular cycle", () => {
    expect(
      scheduleRecordIdOf(
        cycleScheduleKeyOf(
          regularCycleOf("01JPAYGROUP00000000000000"),
          "2027-01-01",
        ),
      ),
    ).toBe("01JPAYGROUP00000000000000/2027-01-01");
  });

  it("is the Pay group, the cycle and the period's first day for a Supplementary cycle", () => {
    expect(
      scheduleRecordIdOf(
        cycleScheduleKeyOf(
          supplementaryCycleKeyOf("PG", "CYCLE"),
          "2027-01-01",
        ),
      ),
    ).toBe("PG/CYCLE/2027-01-01");
  });

  it("is the Pay group and the Off-cycle for an Off-cycle", () => {
    expect(
      scheduleRecordIdOf(
        offCycleScheduleKeyOf(
          offCycleKeyOf("PG", "01JOFFCYCLE0000000000000000"),
        ),
      ),
    ).toBe("PG/01JOFFCYCLE0000000000000000");
  });

  it("names its key again", () => {
    expect(scheduleKeyOf("PG", "PG/01JOFFCYCLE0000000000000000")).toEqual({
      kind: "off-cycle",
      offCycle: offCycleKeyOf("PG", "01JOFFCYCLE0000000000000000"),
    });
    expect(scheduleKeyOf("PG", "PG/2027-01-01")).toEqual({
      kind: "cycle",
      cycle: regularCycleOf("PG"),
      first: "2027-01-01",
    });
    expect(scheduleKeyOf("PG", "PG/CYCLE/2027-01-01")).toEqual({
      kind: "cycle",
      cycle: supplementaryCycleKeyOf("PG", "CYCLE"),
      first: "2027-01-01",
    });
    expect(scheduleKeyOf("PG", "OTHER/2027-01-01")).toBeUndefined();
  });
});

describe("two Cycles", () => {
  it("are the same when they're one Pay group's Regular cycle", () => {
    expect(sameCycle(regularCycleOf("A"), regularCycleOf("A"))).toBe(true);
    expect(sameCycle(regularCycleOf("A"), regularCycleOf("B"))).toBe(false);
  });

  it("are the same when they're one Supplementary cycle", () => {
    expect(
      sameCycle(
        supplementaryCycleKeyOf("A", "X"),
        supplementaryCycleKeyOf("A", "X"),
      ),
    ).toBe(true);
    expect(
      sameCycle(
        supplementaryCycleKeyOf("A", "X"),
        supplementaryCycleKeyOf("A", "Y"),
      ),
    ).toBe(false);
    expect(
      sameCycle(supplementaryCycleKeyOf("A", "X"), regularCycleOf("A")),
    ).toBe(false);
  });
});
