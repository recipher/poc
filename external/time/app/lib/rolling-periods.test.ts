import { describe, expect, it } from "vitest";

import type { StandingDay } from "./balances.ts";
import { addDays } from "./days.ts";
import type { RollingSetting } from "./rolling-setting.ts";
import {
  backwardPeriodOf,
  forwardPeriodOf,
  rollingChangeText,
  rollingLeaveOf,
  rollingLessThan,
  rollingDifferences,
  rollingExampleText,
} from "./rolling-periods.ts";

const today = "2026-12-24";

const fiveInTwelve: RollingSetting = {
  unit: "days",
  allowance: 5,
  length: { count: 12, unit: "months" },
  runs: "backward",
  proRate: true,
};

const days = (
  date: string,
  count: number,
  state: StandingDay["state"] = "approved",
): StandingDay[] =>
  Array.from({ length: count }, (_, index) => ({
    typeId: "carers",
    state,
    date: addDays(date, index),
    amount: 1,
    minutes: 480,
  }));

const pattern = (from: string, worked: number) => ({
  id: from,
  from,
  weeks: 1,
  minutes: Array.from({ length: 7 }, (_, day) => (day < worked ? 480 : 0)),
});

const leaveOf = (
  counted: readonly StandingDay[],
  {
    setting = {},
    patterns = [],
    adjustments = [],
  }: {
    setting?: Partial<RollingSetting>;
    patterns?: ReturnType<typeof pattern>[];
    adjustments?: { date: string; amount: number }[];
  } = {},
) =>
  rollingLeaveOf({
    setting: { ...fiveInTwelve, ...setting },
    days: counted,
    adjustments,
    patterns,
    fullTimeWeek: { days: 5, minutes: 2400 },
    today,
  });

describe("the backward period ending on a day", () => {
  it.each([
    ["2027-06-14", 12, "months", "2026-06-15"],
    // A month without the date uses its last day.
    ["2027-03-31", 1, "months", "2027-03-01"],
    ["2028-02-29", 12, "months", "2027-03-01"],
    ["2029-02-28", 12, "months", "2028-02-29"],
    ["2027-06-14", 52, "weeks", "2026-06-16"],
    ["2027-06-14", 1, "weeks", "2027-06-08"],
  ] as const)("%s, %i %s long, starts on %s", (end, count, unit, start) => {
    expect(backwardPeriodOf(end, { count, unit })).toEqual({ start, end });
  });
});

describe("the Balance for a day", () => {
  it("is all of it with nothing taken, for a joiner as for anyone", () => {
    expect(leaveOf([]).balanceOn(today)).toEqual({
      entitlement: 5,
      taken: 0,
      booked: 0,
      awaiting: 0,
      left: 5,
    });
    expect(leaveOf([]).changesAfter(today)).toEqual([]);
  });

  it("holds back days booked later that count with the ones taken", () => {
    const leave = leaveOf([...days("2026-03-09", 3), ...days("2027-02-08", 2)]);

    expect(leave.balanceOn(today)).toEqual({
      entitlement: 5,
      taken: 3,
      booked: 2,
      awaiting: 0,
      left: 0,
    });
  });

  it("holds none back for days booked once those taken have dropped out", () => {
    const leave = leaveOf([...days("2026-03-09", 3), ...days("2027-06-14", 3)]);

    expect(leave.balanceOn(today)).toMatchObject({ taken: 3, left: 2 });
    expect(leave.days.every(({ over }) => over === 0)).toBe(true);
  });

  it("counts Requested days as used, apart from those booked", () => {
    const leave = leaveOf([
      ...days("2026-03-09", 1),
      ...days("2027-02-08", 2, "requested"),
    ]);

    expect(leave.balanceOn(today)).toEqual({
      entitlement: 5,
      taken: 1,
      booked: 0,
      awaiting: 2,
      left: 2,
    });
  });

  it("goes below nothing where days are over, which count as used", () => {
    const leave = leaveOf(days("2026-03-09", 7));

    expect(leave.balanceOn(today).left).toBe(-2);
  });

  it("goes by the pattern in force that day, up as well as down", () => {
    const leave = leaveOf(days("2026-09-07", 4), {
      patterns: [pattern("2026-01-01", 5), pattern("2026-12-01", 3)],
    });

    expect(leave.balanceOn(today)).toMatchObject({ entitlement: 3, left: -1 });
    expect(leave.days.every(({ over }) => over === 0)).toBe(true);
    expect(leave.balanceOn("2026-11-30")).toMatchObject({ left: 1 });

    const six = { patterns: [pattern("2026-01-01", 6)] };
    expect(leaveOf([], six).balanceOn(today).left).toBe(6);
    expect(
      leaveOf([], { ...six, setting: { proRate: false } }).balanceOn(today)
        .left,
    ).toBe(5);
  });

  it("is in minutes where the Type counts in hours", () => {
    const leave = leaveOf(days("2026-09-07", 2), {
      setting: { unit: "hours", allowance: 2400 },
      patterns: [pattern("2026-01-01", 6)],
    });

    expect(leave.unit).toBe("hours");
    expect(leave.balanceOn(today)).toMatchObject({
      entitlement: 2880,
      taken: 960,
      left: 1920,
    });
  });
});

describe("the days over", () => {
  it("are judged in date order, a long leave partly within and partly over", () => {
    const leave = leaveOf(days("2026-03-09", 7));

    expect(leave.days.filter(({ over }) => over > 0)).toEqual([
      { date: "2026-03-14", amount: 1, entitlement: 5, over: 1 },
      { date: "2026-03-15", amount: 1, entitlement: 5, over: 1 },
    ]);
  });

  it("are the later ones where earlier leave is added", () => {
    const june = days("2027-06-14", 3);

    expect(leaveOf(june).days.some(({ over }) => over > 0)).toBe(false);
    expect(
      leaveOf([...june, ...days("2027-01-11", 4, "requested")]).days.filter(
        ({ over }) => over > 0,
      ),
    ).toEqual([
      { date: "2027-06-15", amount: 1, entitlement: 5, over: 1 },
      { date: "2027-06-16", amount: 1, entitlement: 5, over: 1 },
    ]);
  });

  it("may be over by half a day, two halves of one day counting together", () => {
    const [morning] = days("2026-03-14", 1);
    const half = { ...morning!, amount: 0.5, minutes: 240 };
    const leave = leaveOf([
      half,
      ...days("2026-03-09", 4),
      half,
      { ...half, date: "2026-03-16" },
    ]);

    expect(leave.days.at(-2)).toEqual({
      date: "2026-03-14",
      amount: 1,
      entitlement: 5,
      over: 0,
    });
    expect(leave.days.at(-1)).toEqual({
      date: "2026-03-16",
      amount: 0.5,
      entitlement: 5,
      over: 0.5,
    });
  });
});

describe("when the Balance changes", () => {
  it("gives each date days drop out, with what's left from it", () => {
    const leave = leaveOf([...days("2026-03-09", 2), ...days("2026-09-07", 1)]);

    expect(leave.changesAfter(today)).toEqual([
      { on: "2027-03-09", left: 3, by: 1, because: "leave" },
      { on: "2027-03-10", left: 4, by: 1, because: "leave" },
      { on: "2027-09-07", left: 5, by: 1, because: "leave" },
    ]);
  });

  it("gives a fall once leave booked further off than a period is in reach", () => {
    // Its period starts on 15 June 2027.
    const leave = leaveOf(days("2028-06-14", 1));

    expect(leave.balanceOn(today).left).toBe(5);
    expect(leave.changesAfter(today)).toEqual([
      { on: "2027-06-15", left: 4, by: -1, because: "leave" },
      { on: "2029-06-14", left: 5, by: 1, because: "leave" },
    ]);
  });

  it("says nothing of days that drop out while booked leave still holds it", () => {
    const leave = leaveOf([...days("2026-03-09", 3), ...days("2027-06-14", 3)]);

    expect(leave.changesAfter(today).map(({ on, left }) => [on, left])).toEqual(
      [
        ["2028-06-14", 3],
        ["2028-06-15", 4],
        ["2028-06-16", 5],
      ],
    );
  });

  it("gives the day a new Working pattern changes the amount", () => {
    const leave = leaveOf([], {
      patterns: [pattern("2026-01-01", 5), pattern("2027-04-01", 4)],
    });

    expect(leave.changesAfter(today)).toEqual([
      { on: "2027-04-01", left: 4, by: -1, because: "pattern" },
    ]);
  });
});

describe("the forward period opened on a day", () => {
  it.each([
    ["2027-06-01", 12, "months", "2028-05-31"],
    // A month without the date uses its last day, as a Window's close does.
    ["2027-01-31", 1, "months", "2027-02-27"],
    ["2028-02-29", 12, "months", "2029-02-27"],
    ["2027-02-28", 12, "months", "2028-02-27"],
    ["2027-06-01", 52, "weeks", "2028-05-29"],
    ["2027-06-01", 1, "weeks", "2027-06-07"],
  ] as const)("%s, %i %s long, ends on %s", (start, count, unit, end) => {
    expect(forwardPeriodOf(start, { count, unit })).toEqual({ start, end });
  });
});

describe("forward Rolling periods", () => {
  const forward = { setting: { runs: "forward" } } as const;
  const periodsOf = (leave: ReturnType<typeof leaveOf>) =>
    leave.periods.map(({ start, end, left }) => [start, end, left]);

  it("open on the first counted day, Requested included, and next on the first after one ends, with a gap between", () => {
    const leave = leaveOf(
      [
        ...days("2026-06-08", 2),
        ...days("2027-01-11", 1, "requested"),
        // The first ended on 7 June.
        ...days("2027-08-02", 1, "requested"),
      ],
      forward,
    );

    expect(leave.periods).toEqual([
      {
        start: "2026-06-08",
        end: "2027-06-07",
        entitlement: 5,
        taken: 2,
        booked: 0,
        awaiting: 1,
        left: 2,
      },
      {
        start: "2027-08-02",
        end: "2028-08-01",
        entitlement: 5,
        taken: 0,
        booked: 0,
        awaiting: 1,
        left: 4,
      },
    ]);
    expect(leave.balanceOn(today)).toMatchObject({ taken: 2, left: 2 });
    // In the gap none is open, so all of it could be taken.
    expect(leave.balanceOn("2027-07-01")).toEqual({
      entitlement: 5,
      taken: 0,
      booked: 0,
      awaiting: 0,
      left: 5,
    });
  });

  it("split leave across an end by day, the first after it opening a new one", () => {
    const leave = leaveOf(
      [...days("2026-06-08", 3), ...days("2027-06-05", 7)],
      forward,
    );

    expect(periodsOf(leave)).toEqual([
      ["2026-06-08", "2027-06-07", -1],
      ["2027-06-08", "2028-06-07", 1],
    ]);
    // Three before the end, of the two left, and four after it.
    expect(leave.days.filter(({ over }) => over > 0)).toEqual([
      { date: "2027-06-07", amount: 1, entitlement: 5, over: 1 },
    ]);
  });

  it("go by the pattern on the opening day throughout", () => {
    const patterns = [pattern("2026-01-01", 5), pattern("2026-12-01", 3)];
    const leave = leaveOf(
      [...days("2026-09-07", 4), ...days("2027-10-04", 1)],
      { ...forward, patterns },
    );

    expect(leave.periods.map(({ entitlement }) => entitlement)).toEqual([5, 3]);
    expect(leave.balanceOn(today).left).toBe(1);
    // With none open, by the pattern that day.
    expect(leaveOf([], { ...forward, patterns }).balanceOn(today).left).toBe(3);
  });

  it("all shift when earlier leave is recorded late", () => {
    const held = [...days("2026-06-08", 1), ...days("2027-06-08", 1)];

    expect(periodsOf(leaveOf(held, forward))).toEqual([
      ["2026-06-08", "2027-06-07", 4],
      ["2027-06-08", "2028-06-07", 4],
    ]);
    // The first now holds June 2026, and ends before the next June.
    expect(
      periodsOf(leaveOf([...days("2026-03-02", 1), ...held], forward)),
    ).toEqual([
      ["2026-03-02", "2027-03-01", 3],
      ["2027-06-08", "2028-06-07", 4],
    ]);
  });

  it("change what's left as one opens and ends, and by the pattern where none is open", () => {
    const leave = leaveOf(
      [...days("2026-06-08", 2), ...days("2027-08-02", 1)],
      {
        ...forward,
        patterns: [pattern("2026-01-01", 5), pattern("2027-07-01", 4)],
      },
    );

    expect(leave.changesAfter(today)).toEqual([
      { on: "2027-06-08", left: 5, by: 2, because: "leave" },
      { on: "2027-07-01", left: 4, by: -1, because: "pattern" },
      { on: "2027-08-02", left: 3, by: -1, because: "leave" },
      { on: "2028-08-02", left: 4, by: 1, because: "leave" },
    ]);
  });
});

describe("an Adjustment in backward Rolling periods", () => {
  const added = (date: string, amount: number) => ({
    adjustments: [{ date, amount }],
  });

  it("counts for each day whose period holds its date: 1 March 2027 until 29 February 2028", () => {
    const leave = leaveOf([], added("2027-03-01", 2));

    expect(leave.adjustmentPeriod("2027-03-01")).toEqual({
      start: "2027-03-01",
      end: "2028-02-29",
    });
    expect(
      ["2027-02-28", "2027-03-01", "2028-02-29", "2028-03-01"].map(
        (day) => leave.balanceOn(day).left,
      ),
    ).toEqual([5, 7, 7, 5]);
  });

  it.each([
    ["2027-02-28", 1, "months", "2027-03-27"],
    ["2028-02-29", 12, "months", "2029-02-28"],
    ["2027-03-01", 1, "weeks", "2027-03-07"],
  ] as const)("on %s, in %i %s, counts until %s", (date, count, unit, end) => {
    expect(
      leaveOf([], { setting: { length: { count, unit } } }).adjustmentPeriod(
        date,
      ),
    ).toEqual({ start: date, end });
  });

  it("clears days already over only when dated on or before them", () => {
    const over = (date: string) =>
      leaveOf(days("2026-03-09", 7), added(date, 2)).days.filter(
        ({ over }) => over > 0,
      ).length;

    expect(over("2026-03-14")).toBe(0);
    expect(over("2026-03-15")).toBe(1);
    expect(over("2026-03-16")).toBe(2);
  });

  it("isn't pro-rated, and one taking away may leave less than nothing", () => {
    const part = { patterns: [pattern("2026-01-01", 3)] };

    expect(
      leaveOf([], { ...part, ...added("2026-12-01", 1) }).balanceOn(today),
    ).toMatchObject({ entitlement: 4, left: 4 });
    expect(
      leaveOf([], { ...part, ...added("2026-12-01", -4) }).balanceOn(today)
        .left,
    ).toBe(-1);
  });

  it("is among the dates the Balance changes, starting and stopping", () => {
    const leave = leaveOf([], added("2027-03-01", 1));
    const changes = leave.changesAfter(today);

    expect(changes).toEqual([
      { on: "2027-03-01", left: 6, by: 1, because: "adjustment", starts: 1 },
      { on: "2028-03-01", left: 5, by: -1, because: "adjustment", stops: 1 },
    ]);
    expect(changes.map((change) => rollingChangeText(change, "days"))).toEqual([
      "1 day added starts counting",
      "1 day added stops counting",
    ]);
  });

  it("stops counting beside leave that drops out the same day, each said", () => {
    // Two days back, less one added.
    const both = leaveOf(
      [{ ...days("2026-03-09", 1)[0]!, amount: 2 }],
      added("2026-03-09", 1),
    ).changesAfter(today);
    expect(both).toEqual([
      { on: "2027-03-09", left: 5, by: 1, because: "leave", stops: 1 },
    ]);
    expect(rollingChangeText(both[0]!, "days")).toBe(
      "2 days back, 1 day added stops counting",
    );

    const [away] = leaveOf([], added("2026-03-09", -1.5)).changesAfter(today);
    expect(rollingChangeText(away!, "days")).toBe(
      "1.5 days taken away stop counting",
    );
  });

  it("countered on the same date, changes nothing", () => {
    const leave = leaveOf([], {
      adjustments: [
        { date: "2026-12-01", amount: 2 },
        { date: "2026-12-01", amount: -2 },
      ],
    });

    expect(leave.balanceOn(today).left).toBe(5);
    expect(leave.changesAfter(today)).toEqual([]);
  });
});

describe("an Adjustment in forward Rolling periods", () => {
  const forward = (...dates: string[]) => ({
    setting: { runs: "forward" as const },
    adjustments: dates.map((date) => ({ date, amount: 1 })),
  });
  const entitled = (leave: ReturnType<typeof leaveOf>) =>
    leave.periods.map(({ start, entitlement }) => [start, entitlement]);
  // To 7 June 2027, then none until 2 August.
  const held = [...days("2026-06-08", 1), ...days("2027-08-02", 1)];

  it("counts in the period holding its date, or else in the next to open", () => {
    const within = leaveOf(held, forward("2027-06-07"));
    expect(entitled(within)).toEqual([
      ["2026-06-08", 6],
      ["2027-08-02", 5],
    ]);
    expect(within.adjustmentPeriod("2027-06-07")).toEqual({
      start: "2026-06-08",
      end: "2027-06-07",
    });

    expect(entitled(leaveOf(held, forward("2027-06-08")))).toEqual([
      ["2026-06-08", 5],
      ["2027-08-02", 6],
    ]);
    // One before them all is for the first.
    expect(entitled(leaveOf(held, forward("2026-01-05")))).toEqual([
      ["2026-06-08", 6],
      ["2027-08-02", 5],
    ]);
  });

  it("opens none, waiting for the next, and adds to what a new one would give", () => {
    const leave = leaveOf(days("2026-06-08", 1), forward("2027-07-01"));

    expect(leave.periods).toHaveLength(1);
    expect(leave.adjustmentPeriod("2027-07-01")).toBeUndefined();
    expect(leave.balanceOn(today).left).toBe(4);
    expect(leave.balanceOn("2027-06-20").left).toBe(6);
    // Years on, it still waits.
    expect(leave.balanceOn("2030-01-01").left).toBe(6);
    // One opened too early to reach its date wouldn't hold it.
    const later = leaveOf([], forward("2028-03-01"));
    expect(later.balanceOn(today).left).toBe(5);
    expect(later.changesAfter(today)).toEqual([
      { on: "2027-03-02", left: 6, by: 1, because: "adjustment", starts: 1 },
    ]);
  });

  it("is placed again by its date when periods move", () => {
    const adjusted = forward("2027-06-05");

    expect(entitled(leaveOf(held, adjusted))[0]).toEqual(["2026-06-08", 6]);
    // The first now ends on 1 March 2027.
    expect(
      entitled(leaveOf([...days("2026-03-02", 1), ...held], adjusted)),
    ).toEqual([
      ["2026-03-02", 5],
      ["2027-08-02", 6],
    ]);
  });

  it("clears days over from anywhere in their period", () => {
    const over = (...dates: string[]) =>
      leaveOf(days("2026-06-08", 6), forward(...dates)).days.filter(
        ({ over }) => over > 0,
      ).length;

    expect(over()).toBe(1);
    expect(over("2027-06-07")).toBe(0);
    expect(over("2027-06-08")).toBe(1);
  });
});

describe("a per-Rolling-period setting in words", () => {
  it("is an example in dates", () => {
    expect(rollingExampleText(fiveInTwelve)).toBe(
      "A day taken on 10 Mar 2027 is counted with everything taken since 11 Mar 2026.",
    );
    expect(
      rollingExampleText({
        ...fiveInTwelve,
        length: { count: 2, unit: "weeks" },
      }),
    ).toBe(
      "A day taken on 10 Mar 2027 is counted with everything taken since 25 Feb 2027.",
    );
    expect(rollingExampleText({ ...fiveInTwelve, runs: "forward" })).toBe(
      "First taken on 10 Mar 2027: that period runs to 9 Mar 2028. The next starts with the first day taken after that.",
    );
  });

  it("says what differs from the layer above, and only then", () => {
    expect(rollingDifferences(fiveInTwelve, fiveInTwelve)).toEqual([]);
    expect(
      rollingDifferences(
        {
          ...fiveInTwelve,
          allowance: 10,
          length: { count: 26, unit: "weeks" },
          proRate: false,
        },
        fiveInTwelve,
      ),
    ).toEqual([
      "10 days, not 5 days",
      "in any 26 weeks, not 12 months",
      "not pro-rated",
    ]);
    const forward: RollingSetting = { ...fiveInTwelve, runs: "forward" };
    expect(rollingDifferences(forward, fiveInTwelve)).toEqual([
      "from the first day taken, not back from each day taken",
    ]);
    expect(
      rollingDifferences(
        { ...forward, length: { count: 6, unit: "months" } },
        forward,
      ),
    ).toEqual(["in 6 months, not 12 months"]);
  });

  it("says which calendar days it counts where that differs, and nothing of pro-rating", () => {
    const every: RollingSetting = {
      ...fiveInTwelve,
      unit: "calendarDays",
      proRate: false,
    };
    const own: RollingSetting = {
      ...every,
      dayCount: { days: "exceptHolidays" },
    };

    expect(rollingDifferences(own, every)).toEqual([
      "every day except Holidays, not every day",
    ]);
    expect(rollingDifferences(own, own)).toEqual([]);
    expect(rollingDifferences(own, fiveInTwelve)).toEqual([
      "5 calendar days, not 5 days",
    ]);
  });

  it("gives less with a smaller amount, or the same in a longer period", () => {
    const months = (allowance: number, count: number): RollingSetting => ({
      ...fiveInTwelve,
      allowance,
      length: { count, unit: "months" },
    });
    expect(rollingLessThan(months(5, 12), months(5, 12))).toEqual([]);
    expect(rollingLessThan(months(6, 6), months(5, 12))).toEqual([]);
    expect(rollingLessThan(months(3, 12), months(5, 12))).toEqual([
      "3 days, not 5 days",
    ]);
    expect(rollingLessThan(months(5, 12), months(5, 6))).toEqual([
      "in any 12 months, not 6 months",
    ]);
    // 52 weeks is a day or two shorter than 12 months.
    expect(
      rollingLessThan(fiveInTwelve, {
        ...fiveInTwelve,
        length: { count: 52, unit: "weeks" },
      }),
    ).toEqual(["in any 12 months, not 52 weeks"]);
    // Back from each day, no 12 months may hold more than the amount.
    const forward: RollingSetting = { ...fiveInTwelve, runs: "forward" };
    expect(rollingLessThan(forward, fiveInTwelve)).toEqual([]);
    expect(rollingLessThan(fiveInTwelve, forward)).toEqual([
      "back from each day taken, not from the first day taken",
    ]);
  });

  it("leaves the amount out where the Day counts differ, but not the period or its direction", () => {
    const every: RollingSetting = {
      ...fiveInTwelve,
      unit: "calendarDays",
      length: { count: 6, unit: "months" },
      runs: "forward",
      proRate: false,
    };
    const own: RollingSetting = {
      ...every,
      dayCount: { days: "exceptHolidays" },
      allowance: 3,
      length: { count: 12, unit: "months" },
      runs: "backward",
    };

    expect(rollingLessThan(own, every)).toEqual([
      "in any 12 months, not 6 months",
      "back from each day taken, not from the first day taken",
    ]);
    expect(rollingLessThan({ ...every, allowance: 3 }, every)).toEqual([
      "3 calendar days, not 5 calendar days",
    ]);
  });

  it("notes turning pro-rating on where both layers count Working days or hours", () => {
    const whole: RollingSetting = { ...fiveInTwelve, proRate: false };
    const proRated: RollingSetting = { ...fiveInTwelve, proRate: true };

    expect(rollingLessThan(proRated, whole)).toEqual([
      "pro-rated, not given whole",
    ]);
    expect(
      rollingLessThan(
        { ...proRated, unit: "hours", allowance: 40 * 60 },
        whole,
      ),
    ).toEqual(["pro-rated, not given whole"]);
    // Turning pro-rating off is not less.
    expect(rollingLessThan(whole, proRated)).toEqual([]);
    // Calendar days already count a part-timer's days off.
    expect(
      rollingLessThan(proRated, { ...whole, unit: "calendarDays" }),
    ).toEqual([]);
    expect(
      rollingLessThan({ ...proRated, unit: "calendarDays" }, whole),
    ).toEqual([]);
  });

  it("still compares length, direction and pro-rating when Units differ or Allowance is blank", () => {
    const above: RollingSetting = {
      ...fiveInTwelve,
      unit: "days",
      length: { count: 6, unit: "months" },
      runs: "forward",
      proRate: false,
    };

    expect(
      rollingLessThan(
        {
          unit: "hours",
          allowance: 60,
          length: { count: 12, unit: "months" },
          runs: "backward",
          proRate: true,
        },
        above,
      ),
    ).toEqual([
      "in any 12 months, not 6 months",
      "back from each day taken, not from the first day taken",
      "pro-rated, not given whole",
    ]);

    expect(
      rollingLessThan(
        {
          unit: "days",
          allowance: undefined,
          length: { count: 12, unit: "months" },
          runs: "backward",
          proRate: true,
        },
        above,
      ),
    ).toEqual([
      "in any 12 months, not 6 months",
      "back from each day taken, not from the first day taken",
      "pro-rated, not given whole",
    ]);
  });
});
