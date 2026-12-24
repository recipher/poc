import { describe, expect, it } from "vitest";

import type { StandingDay } from "./balances.ts";
import { addDays } from "./days.ts";
import {
  askingInRolling,
  couldBeTakenText,
  leftInRollingText,
  otherDaysOf,
  overRollingText,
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
  }: {
    allowance?: number;
    unit?: "days" | "hours";
    count?: number;
    patterns?: ReturnType<typeof pattern>[];
    family?: "leave" | "absence";
  } = {},
) => {
  const asks = askingInRolling({
    rolling: {
      setting: {
        unit,
        allowance,
        length: { count, unit: "months" },
        runs: "backward",
        proRate: true,
      },
      days: held,
      fullTimeWeek: { days: 5, minutes: 2400 },
    },
    asked,
    from: asked[0]!.date,
    patterns,
    today: "2026-12-24",
  });
  return {
    could: couldBeTakenText(asks),
    left: leftInRollingText(asks),
    warnings: overRollingText(asks, family),
  };
};

describe("asking for leave in a backward Rolling period", () => {
  it("says what could be taken on the first day, days back by then counted", () => {
    // Four days last March: two are back by 10 Mar,
    // and a third while they're off.
    expect(asking(days("2026-03-09", 4), days("2027-03-10", 2))).toEqual({
      could: "On 10 Mar 2027, 3 days could be taken.",
      left: "Left on 10 Mar 2027: 3 days → 2 days",
      warnings: [],
    });
  });

  it("splits one long leave into what's within the amount and what's over", () => {
    expect(asking([], days("2027-05-03", 7))).toEqual({
      could: "On 3 May 2027, 5 days could be taken.",
      left: "Left on 3 May 2027: 5 days → 2 days over",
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
      could: "On 11 Jan 2027, 0 days could be taken.",
      left: "Left on 11 Jan 2027: 1 day over → 3 days over",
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
      could: "On 5 Mar 2027, 0h could be taken.",
      left: "Left on 5 Mar 2027: 0h → 4h over",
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
    expect(left).toBe("Left on 11 Jan 2027: 2 days over → 3 days over");
    expect(warnings).toEqual([
      "With leave already here, 3 days over on 11 Jan 2027.",
    ]);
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
