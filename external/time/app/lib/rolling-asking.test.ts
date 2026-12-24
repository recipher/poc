import { describe, expect, it } from "vitest";

import type { StandingDay } from "./balances.ts";
import { addDays } from "./days.ts";
import {
  askingInRolling,
  fallsInText,
  leftInRollingText,
  otherDaysOf,
  overRollingText,
  startsNewText,
} from "./rolling-asking.ts";

type Day = Pick<StandingDay, "state" | "date" | "amount" | "minutes">;

/** `count` days in a row from `date`, each a whole one of 8 hours. */
const days = (
  date: string,
  count: number,
  state: StandingDay["state"] = "approved",
): Day[] =>
  Array.from({ length: count }, (_, index) => ({
    state,
    date: addDays(date, index),
    amount: 1,
    minutes: 480,
  }));
const half = (date: string, state: StandingDay["state"] = "approved"): Day => ({
  state,
  date,
  amount: 0.5,
  minutes: 240,
});
/** A Working pattern of `worked` days a week, 8 hours each, from `from`. */
const pattern = (from: string, worked: number) => ({
  id: from,
  from,
  weeks: 1,
  minutes: Array.from({ length: 7 }, (_, day) => (day < worked ? 480 : 0)),
});

/** What asking for `asked` does to 5 days in any 12 months, `held` there. */
const asking = (
  held: readonly Day[],
  asked: readonly Day[],
  {
    allowance = 5,
    unit = "days",
    count = 12,
    patterns = [],
    family = "leave",
    runs = "backward",
    adjustments = [],
  }: {
    allowance?: number;
    unit?: "days" | "hours";
    count?: number;
    patterns?: ReturnType<typeof pattern>[];
    family?: "leave" | "absence";
    runs?: "forward" | "backward";
    adjustments?: { date: string; amount: number }[];
  } = {},
) => {
  const asks = askingInRolling({
    rolling: {
      setting: {
        unit,
        allowance,
        length: { count, unit: "months" },
        runs,
        proRate: true,
      },
      days: held,
      adjustments,
      fullTimeWeek: { days: 5, minutes: 2400 },
    },
    asked,
    from: asked[0]!.date,
    patterns,
    today: "2026-12-24",
  });
  return {
    says: fallsInText(asks),
    starts: startsNewText(asks),
    left: leftInRollingText(asks),
    warnings: overRollingText(asks, family),
  };
};

describe("asking for leave in a backward Rolling period", () => {
  it("says what could be taken on the first day, days back by then counted", () => {
    // Four days last March: two are back by 10 Mar,
    // and a third while they're off.
    expect(asking(days("2026-03-09", 4), days("2027-03-10", 2))).toEqual({
      says: ["On 10 Mar 2027, 3 days could be taken."],
      starts: [],
      left: ["Left on 10 Mar 2027: 3 days → 2 days"],
      warnings: [],
    });
  });

  it("counts an Adjustment on the days whose period holds its date", () => {
    const adjustments = [{ date: "2027-05-06", amount: 2 }];
    // The first three days fall before it, and have the five given.
    expect(asking([], days("2027-05-03", 7), { adjustments })).toEqual({
      says: ["On 3 May 2027, 5 days could be taken."],
      starts: [],
      left: ["Left on 3 May 2027: 5 days → 0 days"],
      warnings: [],
    });
    expect(
      asking([], days("2027-05-03", 1), {
        allowance: 0,
        adjustments: [{ date: "2027-05-03", amount: -1 }],
      }).warnings,
    ).toEqual(["1 day over the 0 days given in any 12 months: 3 May 2027."]);
  });

  it("splits one long leave into what's within the amount and what's over", () => {
    expect(asking([], days("2027-05-03", 7))).toEqual({
      says: ["On 3 May 2027, 5 days could be taken."],
      starts: [],
      left: ["Left on 3 May 2027: 5 days → 2 days over"],
      warnings: [
        "2 days over the 5 days given in any 12 months: 8–9 May 2027.",
      ],
    });
  });

  it("names later leave it puts over, Approved and Requested apart, and none over already", () => {
    const june = [
      ...days("2027-06-14", 4),
      ...days("2027-07-01", 1, "requested"),
      // Over already.
      ...days("2027-08-02", 1),
    ];
    expect(asking(june, days("2027-01-11", 2))).toEqual({
      says: ["On 11 Jan 2027, 0 days could be taken."],
      starts: [],
      left: ["Left on 11 Jan 2027: 1 day over → 3 days over"],
      warnings: [
        "Puts leave already Approved over too: 17 Jun 2027.",
        "Puts leave already Requested over too: 1 Jul 2027.",
      ],
    });
  });

  it("judges in date order: leave after what's booked goes over itself", () => {
    expect(
      asking(days("2027-01-11", 4), days("2027-06-14", 3)).warnings,
    ).toEqual([
      "2 days over the 5 days given in any 12 months: 15–16 Jun 2027.",
    ]);
  });

  it("puts other leave over in one period and its own days in the next", () => {
    const { warnings } = asking(
      days("2027-01-20", 2),
      [...days("2027-01-18", 1), ...days("2027-01-22", 1)],
      { allowance: 2, count: 1 },
    );
    expect(warnings).toEqual([
      "1 day over the 2 days given in any 1 month: 22 Jan 2027.",
      "Puts leave already Approved over too: 21 Jan 2027.",
    ]);
  });

  it("counts half days and hours, and Absence by its name", () => {
    expect(
      asking(
        [...days("2027-03-01", 4), half("2027-03-05"), half("2027-04-05")],
        [half("2027-03-05", "requested")],
        { unit: "hours", allowance: 2400, family: "absence" },
      ),
    ).toEqual({
      says: ["On 5 Mar 2027, 0h could be taken."],
      starts: [],
      left: ["Left on 5 Mar 2027: 0h → 4h over"],
      warnings: ["Puts absence already Approved over too: 5 Apr 2027."],
    });
  });

  it("says nothing of an amount its days over don't share", () => {
    expect(
      asking([], days("2027-05-03", 6), {
        patterns: [pattern("2026-01-01", 5), pattern("2027-05-08", 4)],
        allowance: 4.5,
      }).warnings,
    ).toEqual(["1.5 days over what’s given in any 12 months: 7–8 May 2027."]);
  });

  it("says what's left is over even where no further day is", () => {
    // From June their pattern gives 1 day, and both booked are over by it.
    const { left, warnings } = asking(
      [...days("2027-01-04", 2), ...days("2027-06-07", 1)],
      days("2027-01-11", 1),
      { patterns: [pattern("2026-01-01", 5), pattern("2027-06-01", 1)] },
    );
    expect(left).toEqual(["Left on 11 Jan 2027: 2 days over → 3 days over"]);
    expect(warnings).toEqual([
      "With leave already here, 3 days over on 11 Jan 2027.",
    ]);
  });
});

describe("asking for leave in a forward Rolling period", () => {
  const forward = { runs: "forward" } as const;

  it("says how much falls in the period open, and what that leaves", () => {
    expect(
      asking(days("2026-06-08", 2), days("2027-01-11", 2), forward),
    ).toEqual({
      says: ["2 days in the 12 months 8 Jun 2026 – 7 Jun 2027, leaving 1 day."],
      starts: [],
      left: [
        "2 days in the 12 months 8 Jun 2026 – 7 Jun 2027, left: 3 days → 1 day",
      ],
      warnings: [],
    });
  });

  it("splits it across an end, and says when that starts a new one", () => {
    expect(
      asking(days("2026-06-08", 1), days("2027-06-05", 5), forward),
    ).toEqual({
      says: [
        "3 days in the 12 months 8 Jun 2026 – 7 Jun 2027, leaving 1 day.",
        "2 days in the 12 months 8 Jun 2027 – 7 Jun 2028, leaving 3 days.",
      ],
      starts: ["Starts a new 12 months on 8 Jun 2027."],
      left: [
        "3 days in the 12 months 8 Jun 2026 – 7 Jun 2027, left: 4 days → 1 day",
        "2 days in the 12 months 8 Jun 2027 – 7 Jun 2028, left: 5 days → 3 days",
      ],
      warnings: [],
    });
  });

  it("starts one sooner than leave already booked would, and names what that puts over", () => {
    // June's opened its own; now March's holds it.
    expect(
      asking(
        [...days("2027-06-14", 3), ...days("2027-07-05", 1, "requested")],
        days("2027-03-08", 3),
        forward,
      ),
    ).toEqual({
      says: [
        "3 days in the 12 months 8 Mar 2027 – 7 Mar 2028, leaving 0 days.",
      ],
      starts: ["Starts a new 12 months on 8 Mar 2027, not 14 Jun 2027."],
      left: [
        "3 days in the 12 months 8 Mar 2027 – 7 Mar 2028, left: 1 day → 2 days over",
      ],
      warnings: [
        "Puts leave already Approved over too: 16 Jun 2027.",
        "Puts leave already Requested over too: 5 Jul 2027.",
      ],
    });
  });

  it("names leave a later period, shifted by it, puts over", () => {
    // Two days in each: 15 Jan to 14 Feb, and 20 Feb to 19 Mar. Opened on
    // 10 Jan, the first ends before 14 Feb, whose own then holds three.
    expect(
      asking(
        ["2027-01-15", "2027-02-14", "2027-02-20", "2027-03-10"].flatMap(
          (date) => days(date, 1),
        ),
        days("2027-01-10", 1),
        { ...forward, count: 1, allowance: 2 },
      ),
    ).toMatchObject({
      says: ["1 day in the month 10 Jan 2027 – 9 Feb 2027, leaving 0 days."],
      starts: ["Starts a new month on 10 Jan 2027, not 15 Jan 2027."],
      warnings: ["Puts leave already Approved over too: 10 Mar 2027."],
    });
  });

  it("says its own days over, by the amount given", () => {
    expect(asking([], days("2027-05-03", 7), forward).warnings).toEqual([
      "2 days over the 5 days given in 12 months from the first day taken: 8–9 May 2027.",
    ]);
  });

  it("counts hours", () => {
    expect(
      asking([], days("2027-05-03", 2), {
        ...forward,
        unit: "hours",
        allowance: 4800,
      }).says,
    ).toEqual(["16h in the 12 months 3 May 2027 – 2 May 2028, leaving 64h."]);
  });

  it("says nothing of a period where no day counts", () => {
    const { says, starts, left } = asking(
      days("2026-06-08", 1),
      [{ ...days("2027-01-11", 1)[0]!, amount: 0, minutes: 0 }],
      forward,
    );
    expect([says, starts, left]).toEqual([[], [], []]);
  });
});

it("tells a request's own days from the Standing days they're among", () => {
  const own = days("2027-06-14", 1, "requested");
  const booked = [
    ...days("2027-06-14", 1),
    half("2027-06-15", "requested"),
    half("2027-06-15", "requested"),
  ];
  expect(
    otherDaysOf([...own, ...booked], [...own, half("2027-06-15")]),
  ).toEqual([...days("2027-06-14", 1), half("2027-06-15", "requested")]);
});
