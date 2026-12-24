import { describe, expect, it } from "vitest";

import type { StandingDay } from "./balances.ts";
import { addDays } from "./days.ts";
import type { RollingSetting } from "./rolling-setting.ts";
import {
  backwardPeriodOf,
  forwardPeriodOf,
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

/** `count` days in a row from `date`, each a whole one of 8 hours. */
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

/** A Working pattern of `worked` days a week, 8 hours each, from `from`. */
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
  }: {
    setting?: Partial<RollingSetting>;
    patterns?: ReturnType<typeof pattern>[];
  } = {},
) =>
  rollingLeaveOf({
    setting: { ...fiveInTwelve, ...setting },
    days: counted,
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
    // 3 taken in March 2026, 2 booked in February 2027.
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
    // 3 taken in March 2026, 3 booked in June 2027.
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
    // 4 of 5 used, then a 3-day week.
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
  /** Each period's dates and what it leaves. */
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
});
