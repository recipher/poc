import { describe, expect, it } from "vitest";

import { fourWeeksOf, whosOffOf, type DayOffInput } from "./whos-off";

const day = (overrides: Partial<DayOffInput>): DayOffInput => ({
  date: "2026-06-15",
  workerId: "w1",
  workerName: "Sanne Visser",
  typeId: "t1",
  typeName: "Annual leave",
  state: "approved",
  half: null,
  ...overrides,
});

describe("fourWeeksOf", () => {
  it("gives Monday to Friday of last week, today's week, and the two after", () => {
    expect(fourWeeksOf("2026-06-17")).toEqual([
      ["2026-06-08", "2026-06-09", "2026-06-10", "2026-06-11", "2026-06-12"],
      ["2026-06-15", "2026-06-16", "2026-06-17", "2026-06-18", "2026-06-19"],
      ["2026-06-22", "2026-06-23", "2026-06-24", "2026-06-25", "2026-06-26"],
      ["2026-06-29", "2026-06-30", "2026-07-01", "2026-07-02", "2026-07-03"],
    ]);
  });

  it("takes a weekend day's week as the one it ends", () => {
    expect(fourWeeksOf("2026-06-21")[1]![0]).toBe("2026-06-15");
    expect(fourWeeksOf("2026-06-20")[2]![4]).toBe("2026-06-26");
  });
});

describe("whosOffOf", () => {
  it("puts each Worker off under their day, in their Type's colour, counting each Worker once", () => {
    const { whosOff } = whosOffOf(
      [
        day({ date: "2026-06-16" }),
        day({ date: "2026-06-17" }),
        day({
          date: "2026-06-24",
          workerId: "w2",
          workerName: "Kenji Watanabe",
          typeId: "t2",
          state: "requested",
          half: "morning",
        }),
      ],
      "2026-06-15",
      { t1: 0, t2: 3 },
    );

    expect(whosOff.offToday).toBe(0);
    expect(whosOff.weeks[1]![0]).toEqual({ date: "2026-06-15", off: [] });
    expect(whosOff.weeks[1]![1]!.off).toEqual([
      {
        workerId: "w1",
        workerName: "Sanne Visser",
        typeName: "Annual leave",
        colour: 0,
        state: "approved",
        half: null,
      },
    ]);
    expect(whosOff.weeks[2]![2]!.off).toMatchObject([
      { workerId: "w2", colour: 3, state: "requested", half: "morning" },
    ]);
  });

  it("marks off today Approved or Recorded Time off, not Requested", () => {
    const { offToday, whosOff } = whosOffOf(
      [
        day({ workerId: "w1", state: "approved" }),
        day({ workerId: "w2", state: "recorded", typeId: "t2" }),
        day({ workerId: "w3", state: "requested" }),
        day({ workerId: "w4", date: "2026-06-16" }),
      ],
      "2026-06-15",
      { t1: 0, t2: 1 },
    );

    expect(whosOff.offToday).toBe(2);
    expect(offToday).toEqual({
      w1: { typeName: "Annual leave", colour: 0 },
      w2: { typeName: "Annual leave", colour: 1 },
    });
  });
});
