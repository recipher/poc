// @vitest-environment node
import { describe, expect, it } from "vitest";

import { yearsFrom } from "../test/leave-years.ts";
import { blocksOf } from "./blocks.ts";
import type { DayCount } from "./day-counts.ts";
import { brokenLimitsOf, proposedLimitsOf } from "./limits.ts";
import { lastFitOf, requirementRemindersDue } from "./requirement-reminders.ts";
import { requirementChangesOf, requirementsOf } from "./requirements.ts";
import {
  contradictionsOf,
  type SchedulingRule,
  totalOverAllowanceOf,
} from "./scheduling.ts";
import type { WorkingCalendar } from "./working-days.ts";

// Blocks and Scheduling rules of a Type in calendar days (ADR 0119): a Block
// is as long as the days charged in it, and a rule's days and weeks are the
// days the Type counts, whatever the Worker works.

/**
 * A Worker in Russia on Monday to Friday, with Russia Day on Friday 12 June
 * 2026, and a Holiday on Wednesday 4 November their Legal Entity works.
 */
const calendar: WorkingCalendar = {
  workingWeek: [1, 2, 3, 4, 5],
  holidays: { "2026-06-12": "Russia Day" },
  closures: {},
  workedHolidays: { "2026-11-04": "Unity Day" },
  floatingHolidays: {},
};

const every: DayCount = { days: "every" };
const exceptHolidays: DayCount = { days: "exceptHolidays" };
const exceptSundays: DayCount = {
  days: "exceptHolidaysAndRestDay",
  restDay: 7,
};

let ids = 0;
/** A piece of Standing Time off, Approved. */
const piece = (firstDay: string, lastDay: string) => ({
  id: `piece-${++ids}`,
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
  state: "approved" as const,
});

/** Monday to Friday, twice, the weekend between left out: 6 to 17 July. */
const twoWeeksApart = [
  piece("2026-07-06", "2026-07-10"),
  piece("2026-07-13", "2026-07-17"),
];
/** The same days, with the weekend entered. */
const straightThrough = [piece("2026-07-06", "2026-07-17")];

describe("a Block of a Type in calendar days", () => {
  const lengths = (
    pieces: Parameters<typeof blocksOf>[0],
    dayCount?: DayCount,
  ) => blocksOf(pieces, calendar, dayCount).map(({ days }) => days);

  it("is as long as the days charged in it, a weekend between its pieces only where it's entered", () => {
    expect(lengths(twoWeeksApart, every)).toEqual([10]);
    expect(lengths(straightThrough, every)).toEqual([12]);
    // In Working days it's 10 either way.
    expect(lengths(twoWeeksApart)).toEqual([10]);
    expect(lengths(straightThrough)).toEqual([10]);
  });

  it("leaves out the Holidays and rest days its Day count does, one the Legal Entity works too", () => {
    // Monday 8 to Sunday 14 June, Russia Day on the Friday.
    const june = [piece("2026-06-08", "2026-06-14")];
    expect(lengths(june, every)).toEqual([7]);
    expect(lengths(june, exceptHolidays)).toEqual([6]);
    expect(lengths(june, exceptSundays)).toEqual([5]);
    // Monday 2 to Friday 6 November, the Wednesday a Worked Holiday.
    expect(
      lengths([piece("2026-11-02", "2026-11-06")], exceptHolidays),
    ).toEqual([4]);
  });

  it("still breaks where a Working day is left between its pieces, and never charges a day twice", () => {
    expect(
      lengths(
        [piece("2026-07-06", "2026-07-09"), piece("2026-07-11", "2026-07-12")],
        every,
      ),
    ).toEqual([4, 2]);
    expect(
      lengths(
        [piece("2026-07-06", "2026-07-11"), piece("2026-07-10", "2026-07-12")],
        every,
      ),
    ).toEqual([7]);
  });
});

const year2026 = { start: "2026-01-01", end: "2026-12-31" };
const allYear = { startDate: "2020-01-06", leavingDate: null };
const leaveYears = yearsFrom({ day: 1, month: 1 });

const rule = (
  kind: "mostInOneBlock" | "shortestBlock",
  amount: number,
  unit: "days" | "weeks",
): SchedulingRule => ({ kind, length: { amount, unit } });

describe("a Limit on a Block of a Type in calendar days", () => {
  const lines = (
    rules: SchedulingRule[],
    pieces: ReturnType<typeof piece>[],
    dayCount?: DayCount,
  ) =>
    brokenLimitsOf({ rules, pieces, calendar, dayCount }).map(
      ({ line }) => line,
    );

  it("counts the days charged, and a week as seven of them, or six without the rest day", () => {
    const twoWeeks = [rule("shortestBlock", 2, "weeks")];
    expect(lines(twoWeeks, straightThrough, every)).toEqual([
      "6–17 Jul is 1 week and 5 days in one Block, less than 2 weeks, agreed when it was approved",
    ]);
    expect(lines(twoWeeks, [piece("2026-07-06", "2026-07-19")], every)).toEqual(
      [],
    );
    // Two weeks to a Saturday: 12 days, six a week.
    const toSaturday = [piece("2026-07-06", "2026-07-18")];
    expect(lines(twoWeeks, toSaturday, exceptSundays)).toEqual([]);
    expect(lines(twoWeeks, toSaturday, exceptHolidays)).toHaveLength(1);
    // Ten Working days are two weeks of a Type in Working days, as ever.
    expect(lines(twoWeeks, twoWeeksApart)).toEqual([]);
  });

  // Half days stored before saving rounded them are never rewritten, and
  // enforce what they'd round to.
  it("holds half days stored already as the whole days they'd round to", () => {
    const halves = [
      rule("shortestBlock", 2.5, "days"),
      rule("mostInOneBlock", 4.5, "days"),
    ];
    const whole = [
      rule("shortestBlock", 3, "days"),
      rule("mostInOneBlock", 4, "days"),
    ];
    const broken = (rules: SchedulingRule[], lastDay: string) =>
      lines(rules, [piece("2026-07-06", lastDay)], every).length;
    for (const [lastDay, breaks] of [
      ["2026-07-07", 1],
      ["2026-07-08", 0],
      ["2026-07-09", 0],
      ["2026-07-10", 1],
    ] as const) {
      expect(broken(halves, lastDay)).toBe(breaks);
      expect(broken(whole, lastDay)).toBe(breaks);
    }
    // But for the most of half a day, which any day is more than.
    expect(
      lines(
        [rule("mostInOneBlock", 0.5, "days")],
        [piece("2026-07-06", "2026-07-06")],
        every,
      ),
    ).toHaveLength(1);
  });

  it("is judged so for new Time off too", () => {
    expect(
      proposedLimitsOf({
        rules: [rule("mostInOneBlock", 11, "days")],
        pieces: [],
        proposed: straightThrough[0]!,
        calendar,
        dayCount: every,
        today: "2026-06-01",
      }),
    ).toEqual(["6–17 Jul is 12 days in one Block, more than 11 calendar days"]);
  });

  it("asks for the same notice, in the same words, whichever days count", () => {
    const notice: SchedulingRule = {
      kind: "notice",
      length: { amount: 1, unit: "months" },
    };
    const said = (dayCount?: DayCount) =>
      proposedLimitsOf({
        rules: [notice],
        pieces: [],
        proposed: straightThrough[0]!,
        calendar,
        dayCount,
        today: "2026-06-22",
      });
    expect(said(every)).toEqual([
      "6–17 Jul is asked for 2 weeks ahead, less than 1 month’s notice",
    ]);
    expect(said(exceptSundays)).toEqual(said());
    expect(said(every)).toEqual(said());
  });
});

/** Russia's 14 calendar days in one go. */
const fourteenInOneGo: SchedulingRule = {
  kind: "requirement",
  id: "fourteen",
  length: { amount: 14, unit: "days" },
};
const twoWeeksInOneGo: SchedulingRule = {
  ...fourteenInOneGo,
  length: { amount: 2, unit: "weeks" },
};
const total = (amount: number, unit: "days" | "weeks"): SchedulingRule => ({
  kind: "total",
  id: "total",
  length: { amount, unit },
});

/** How each of `rules` stands in 2026, in its card's words. */
const stands = (
  rules: SchedulingRule[],
  pieces: ReturnType<typeof piece>[],
  dayCount?: DayCount,
  employed: { startDate: string; leavingDate: string | null } = allYear,
) =>
  requirementsOf({
    rules,
    pieces,
    calendar,
    dayCount,
    bounds: year2026,
    employed,
    today: "2026-06-01",
  });
const linesOf = (...args: Parameters<typeof stands>) =>
  stands(...args).map(({ line }) => line);

describe("a Requirement of a Block of a Type in calendar days", () => {
  it("is met by a Block with enough days charged", () => {
    const fortnight = [piece("2026-07-06", "2026-07-19")];
    expect(linesOf([fourteenInOneGo], fortnight, every)).toEqual([
      "14 calendar days in one go: booked, 6–19 Jul",
    ]);
    expect(linesOf([twoWeeksInOneGo], fortnight, every)).toEqual([
      "2 weeks in one go: booked, 6–19 Jul",
    ]);
    // Two weeks of Mondays to Fridays are only 10.
    expect(linesOf([fourteenInOneGo], twoWeeksApart, every)).toEqual([
      "14 calendar days in one go: not yet booked",
    ]);
    // As they're two weeks in Working days.
    expect(linesOf([twoWeeksInOneGo], twoWeeksApart, every)).toEqual([
      "2 weeks in one go: not yet booked",
    ]);
    expect(linesOf([twoWeeksInOneGo], twoWeeksApart)).toEqual([
      "2 weeks in one go: booked, 6–17 Jul",
    ]);
  });

  it("with a half day stored already, asks for the whole days it would round to", () => {
    const halves: SchedulingRule[] = [
      { ...fourteenInOneGo, length: { amount: 2.5, unit: "days" } },
      total(2.5, "days"),
    ];
    const states = (lastDay: string) =>
      stands(halves, [piece("2026-07-06", lastDay)], every).map(
        ({ state }) => state,
      );
    expect(states("2026-07-07")).toEqual(["notYetBooked", "notYetBooked"]);
    expect(states("2026-07-08")).toEqual(["booked", "booked"]);
  });

  it("asks for the longer Block where a Holiday inside it is left out", () => {
    // Monday 1 to Sunday 14 June, Russia Day inside.
    const june = [piece("2026-06-01", "2026-06-14")];
    expect(linesOf([fourteenInOneGo], june, exceptHolidays)).toEqual([
      "14 calendar days in one go: not yet booked",
    ]);
    expect(
      linesOf(
        [fourteenInOneGo],
        [piece("2026-06-01", "2026-06-15")],
        exceptHolidays,
      ),
    ).toEqual(["14 calendar days in one go: booked, 1–15 Jun"]);
  });

  it("applies where its Season has the calendar days for it, though not the Working days", () => {
    const season = {
      from: { day: 6, month: 7 },
      to: { day: 19, month: 7 },
    };
    const inSeason = { ...fourteenInOneGo, season } as SchedulingRule;
    expect(stands([inSeason], [], every)).toHaveLength(1);
    expect(stands([inSeason], [])).toEqual([]);
  });

  it("is cut down to whole days in a part year", () => {
    // From 1 July, 184 days of 365: 14 days come to 7.06, and 13 to 6.55.
    const joiner = { startDate: "2026-07-01", leavingDate: null };
    const thirteen: SchedulingRule = {
      ...fourteenInOneGo,
      length: { amount: 13, unit: "days" },
    };
    expect(stands([thirteen], [], every, joiner)).toEqual([
      expect.objectContaining({
        length: { amount: 6, unit: "days" },
        madeUp: expect.stringMatching(/rounded down to the nearest whole day/),
      }),
    ]);
    expect(stands([thirteen], [], undefined, joiner)).toEqual([
      expect.objectContaining({
        length: { amount: 6.5, unit: "days" },
        madeUp: expect.stringMatching(/rounded down to the nearest half day/),
      }),
    ]);
  });

  it("is said to be met by new Time off that makes its Block", () => {
    const meets = (proposed: ReturnType<typeof piece>) =>
      requirementChangesOf({
        rules: [fourteenInOneGo],
        pieces: [piece("2026-07-06", "2026-07-10")],
        calendar,
        dayCount: every,
        leaveYears,
        employed: allYear,
        today: "2026-06-01",
        adding: proposed,
      }).meets;
    expect(meets(piece("2026-07-11", "2026-07-19"))).toEqual([
      "Meets 14 calendar days in one go.",
    ]);
    expect(meets(piece("2026-07-13", "2026-07-19"))).toEqual([]);
  });
});

describe("a Requirement of a total of a Type in calendar days", () => {
  it("adds up the days charged, never a weekend left out between two pieces", () => {
    expect(linesOf([total(14, "days")], twoWeeksApart, every)).toEqual([
      "14 calendar days in the Leave year: 10 calendar days booked, 4 still to book",
    ]);
    expect(linesOf([total(12, "days")], straightThrough, every)).toEqual([
      "12 calendar days in the Leave year: booked",
    ]);
  });

  it("in weeks counts each day as a seventh, or a sixth without the rest day", () => {
    const twoWeeks = [total(2, "weeks")];
    const apart = [
      piece("2026-07-06", "2026-07-12"),
      piece("2026-08-03", "2026-08-08"),
    ];
    expect(linesOf(twoWeeks, apart, every)).toEqual([
      "2 weeks in the Leave year: 1.85 weeks booked, 0.15 still to book",
    ]);
    expect(linesOf(twoWeeks, apart, exceptSundays)).toEqual([
      "2 weeks in the Leave year: booked",
    ]);
  });
});

describe("the reminder of a Requirement of a Type in calendar days", () => {
  const due = (
    rules: SchedulingRule[],
    dayCount: DayCount | undefined,
    standing: ReturnType<typeof piece>[] = [],
  ) =>
    requirementRemindersDue({
      rules,
      pieces: [],
      standing,
      calendar,
      dayCount,
      leaveYears,
      employed: allYear,
      today: "2026-12-07",
    }).map(({ lastDayToStart }) => lastDayToStart);

  it("goes by the last day a Block of enough days charged could start", () => {
    // Thursday 31 December back 14 days: Friday 18.
    expect(due([fourteenInOneGo], every)).toEqual(["2026-12-18"]);
    // Two weeks of six days, no Sunday: Friday 18 too. In days, 14 of them
    // go back past Sunday 27 and Sunday 20, to Wednesday 16.
    expect(due([twoWeeksInOneGo], exceptSundays)).toEqual(["2026-12-18"]);
    expect(due([fourteenInOneGo], exceptSundays)).toEqual(["2026-12-16"]);
    // Ten Working days, as ever: Friday 18.
    expect(due([twoWeeksInOneGo], undefined)).toEqual(["2026-12-18"]);
  });

  it("goes by the last day what's missing of a total would fit, a weekend left free among them", () => {
    // Other Time off on Monday 21 to Friday 25 and Monday 28 to Thursday 31:
    // the weekend between is free, then Sunday 20 and Saturday 19.
    const standing = [
      piece("2026-12-21", "2026-12-25"),
      piece("2026-12-28", "2026-12-31"),
    ];
    expect(due([total(4, "days")], every, standing)).toEqual(["2026-12-19"]);
    expect(due([total(4, "days")], undefined, standing)).toEqual([
      "2026-12-15",
    ]);
  });

  it("counts no day partly taken as free", () => {
    expect(
      lastFitOf({
        total: { length: { amount: 1, unit: "days" }, toBook: 1 },
        standing: [{ ...piece("2026-12-31", "2026-12-31"), endsMorning: true }],
        calendar,
        dayCount: every,
        bounds: year2026,
        employed: allYear,
        today: "2026-12-07",
      }),
    ).toBe("2026-12-30");
  });
});

describe("the Policy's notes on the rules of a Type in calendar days", () => {
  it("compare weeks and days at the days it counts in a week", () => {
    const rules = [rule("mostInOneBlock", 13, "days"), twoWeeksInOneGo];
    expect(contradictionsOf(rules, every)).toHaveLength(1);
    expect(contradictionsOf(rules, exceptSundays)).toEqual([]);
    expect(contradictionsOf(rules, undefined)).toEqual([]);
  });

  it("take a day of a Block as one calendar day of its Season", () => {
    const season = { from: { day: 1, month: 7 }, to: { day: 14, month: 7 } };
    const inSeason = { ...fourteenInOneGo, season } as SchedulingRule;
    expect(contradictionsOf([inSeason], every)).toEqual([]);
    // Fourteen of six a week take 16.
    expect(contradictionsOf([inSeason], exceptSundays)).toHaveLength(1);
  });

  it("weigh a total against the Allowance in calendar days", () => {
    const given = {
      allowance: 28,
      unit: "calendarDays" as const,
      standardDay: 480,
      fullTimeWeek: null,
    };
    expect(totalOverAllowanceOf([total(4, "weeks")], given)).toEqual([]);
    expect(totalOverAllowanceOf([total(5, "weeks")], given)).toEqual([
      "5 weeks in the Leave year is more than the Allowance, 28 calendar days.",
    ]);
    // Uruguay's 20 days, of six a week.
    expect(
      totalOverAllowanceOf([total(3, "weeks")], {
        ...given,
        allowance: 18,
        dayCount: exceptSundays,
      }),
    ).toEqual([]);
  });
});
