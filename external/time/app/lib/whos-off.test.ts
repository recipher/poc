import { describe, expect, it } from "vitest";

import {
  allWeekApart,
  fourWeeksOf,
  whosOffOf,
  type DayOffInput,
} from "./whos-off";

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

  it("gives a weekend day that’s today, with who’s off on it, and no weekday", () => {
    const off = [
      day({ workerId: "w1", date: "2026-06-20" }),
      day({ workerId: "w2", date: "2026-06-19" }),
    ];
    const weekendOf = (today: string) =>
      whosOffOf(off, today, {}).whosOff.weekend;

    expect(weekendOf("2026-06-20")).toEqual({
      date: "2026-06-20",
      off: [expect.objectContaining({ workerId: "w1" })],
    });
    expect(weekendOf("2026-06-21")).toEqual({ date: "2026-06-21", off: [] });
    expect(weekendOf("2026-06-19")).toBeNull();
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

describe("allWeekApart", () => {
  const dates = [15, 16, 17, 18, 19].map((date) => `2026-06-${date}`);
  /** This week, with those off on each of its days as `off` says. */
  const week = (off: DayOffInput[]) =>
    whosOffOf(off, "2026-06-17", { t1: 0, t2: 3 }).whosOff.weeks[1]!;
  const allFive = (overrides: Partial<DayOffInput> = {}) =>
    dates.map((date) => day({ date, ...overrides }));
  const kenji = { workerId: "w2", workerName: "Kenji Watanabe" };
  const namesOf = (off: readonly { workerName: string }[]) =>
    off.map(({ workerName }) => workerName);

  it("takes a Worker off from Monday to Friday out of the days, once, and leaves the rest", () => {
    const { allWeek, days } = allWeekApart(
      week([...allFive(), day({ ...kenji, date: "2026-06-16" })]),
    );

    expect(allWeek).toEqual([
      {
        workerId: "w1",
        workerName: "Sanne Visser",
        typeName: "Annual leave",
        colour: 0,
        state: "approved",
        half: null,
      },
    ]);
    expect(days.map(({ date }) => date)).toEqual(dates);
    expect(days.map(({ off }) => namesOf(off))).toEqual([
      [],
      ["Kenji Watanabe"],
      [],
      [],
      [],
    ]);
  });

  it.each<[string, DayOffInput[]]>([
    ["a day they're in", allFive().slice(0, 4)],
    [
      "a Half day",
      [...allFive().slice(0, 4), day({ date: dates[4], half: "morning" })],
    ],
    [
      "another Type",
      [
        ...allFive().slice(0, 4),
        day({ date: dates[4], typeId: "t2", typeName: "Sickness" }),
      ],
    ],
    [
      "another state",
      [...allFive().slice(0, 4), day({ date: dates[4], state: "requested" })],
    ],
  ])("leaves a Worker under the days for %s", (_, off) => {
    const shown = week(off);

    expect(allWeekApart(shown)).toEqual({ allWeek: [], days: shown });
  });
});
