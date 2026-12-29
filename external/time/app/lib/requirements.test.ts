// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  asksForBlock,
  cardRequirementsOf,
  requirementChangesOf,
  requirementsOf,
} from "./requirements.ts";
import type {
  Requirement,
  RuleEmployment,
  SchedulingPiece,
  SchedulingRule,
} from "./scheduling.ts";
import type { WorkingCalendar } from "./working-days.ts";
import { yearsFrom } from "../test/leave-years.ts";

// A Worker in France on Monday to Friday, with Assumption Day on Saturday
// 15 August 2026 and Armistice Day on Wednesday 11 November 2026.
const calendar: WorkingCalendar = {
  workingWeek: [1, 2, 3, 4, 5],
  holidays: { "2026-08-15": "Assumption Day", "2026-11-11": "Armistice Day" },
  closures: {},
  workedHolidays: {},
  floatingHolidays: {},
};

/** France's most in one Block: 4 weeks. */
const fourWeeksAtMost: SchedulingRule = {
  kind: "mostInOneBlock",
  length: { amount: 4, unit: "weeks" },
};

let ids = 0;
/** A piece of Standing Time off, whole days unless it says a Half day. */
const piece = (
  firstDay: string,
  lastDay: string,
  {
    state = "approved",
    startsAfternoon = false,
    endsMorning = false,
  }: {
    state?: "requested" | "approved" | "recorded";
    startsAfternoon?: boolean;
    endsMorning?: boolean;
  } = {},
) => ({
  id: `piece-${++ids}`,
  firstDay,
  lastDay,
  startsAfternoon,
  endsMorning,
  state,
});

/** Belgium's 1 week at any time. */
const aWeekInOneGo: Requirement = {
  kind: "requirement",
  id: "a-week",
  length: { amount: 1, unit: "weeks" },
};

/** The Leave year 2026, a calendar year, as Belgium's is. */
const year2026 = { start: "2026-01-01", end: "2026-12-31" };

/** Employed all of 2026 and after. */
const allYear = { startDate: "2020-01-06", leavingDate: null };

/** Denmark's 3 weeks in one go between 1 May and 30 September. */
const danishSummer: SchedulingRule = {
  kind: "requirement",
  id: "danish-summer",
  length: { amount: 3, unit: "weeks" },
  season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
};

/** Denmark's Leave year from 1 September 2025, whose Season is 2026's summer. */
const danish2025 = { start: "2025-09-01", end: "2026-08-31" };

describe("a Requirement", () => {
  it("is not yet booked until Standing Time off would meet it, then booked with the Block that does", () => {
    expect(
      requirementsOf({
        dayCount: undefined,
        rules: [aWeekInOneGo],
        pieces: [piece("2026-07-06", "2026-07-08", { state: "approved" })],
        calendar,
        bounds: year2026,
        employed: allYear,
        today: "2026-06-01",
      }).map(({ state, line }) => ({ state, line })),
    ).toEqual([
      { state: "notYetBooked", line: "1 week in one go: not yet booked" },
    ]);

    // Monday 3 to Friday 7 August, still Requested: 5 Working days.
    expect(
      requirementsOf({
        dayCount: undefined,
        rules: [aWeekInOneGo],
        pieces: [
          piece("2026-07-06", "2026-07-08", { state: "approved" }),
          piece("2026-08-03", "2026-08-07", { state: "requested" }),
        ],
        calendar,
        bounds: year2026,
        employed: allYear,
        today: "2026-06-01",
      }),
    ).toEqual([
      {
        rule: aWeekInOneGo,
        state: "booked",
        block: { firstDay: "2026-08-03", lastDay: "2026-08-07" },
        length: { amount: 1, unit: "weeks" },
        line: "1 week in one go: booked, 3–7 Aug",
      },
    ]);
  });

  it("is met or unmet once its Leave year has ended", () => {
    const judged = (pieces: SchedulingPiece[]) =>
      requirementsOf({
        dayCount: undefined,
        rules: [aWeekInOneGo],
        pieces,
        calendar,
        bounds: year2026,
        employed: allYear,
        today: "2027-01-04",
      }).map(({ state, line }) => ({ state, line }));

    expect(judged([piece("2026-08-03", "2026-08-07")])).toEqual([
      { state: "met", line: "1 week in one go: met, 3–7 Aug" },
    ]);
    expect(judged([piece("2026-08-03", "2026-08-06")])).toEqual([
      { state: "unmet", line: "1 week in one go: unmet" },
    ]);
  });

  it("with no Season counts only the Leave year's days of a Block running across its end", () => {
    // Monday 28 December 2026 to Friday 8 January 2027: 4 Working days in
    // 2026, 6 in 2027.
    const across = [piece("2026-12-28", "2027-01-08")];
    const judged = (bounds: { start: string; end: string }) =>
      requirementsOf({
        dayCount: undefined,
        rules: [aWeekInOneGo],
        pieces: across,
        calendar,
        bounds,
        employed: allYear,
        today: "2026-12-01",
      }).map(({ line }) => line);

    expect(judged(year2026)).toEqual(["1 week in one go: not yet booked"]);
    expect(judged({ start: "2027-01-01", end: "2027-12-31" })).toEqual([
      "1 week in one go: booked, 28 Dec 2026 – 8 Jan 2027",
    ]);
  });

  it("in weeks follows the Worker's Working pattern on the Block's first day", () => {
    // Monday to Wednesday from 1 June 2026: a week is 3 days.
    const threeDays: WorkingCalendar = {
      ...calendar,
      patterns: [
        {
          id: "pattern",
          from: "2026-06-01",
          weeks: 1,
          minutes: [450, 450, 450, 0, 0, 0, 0],
        },
      ],
    };

    expect(
      requirementsOf({
        dayCount: undefined,
        rules: [aWeekInOneGo],
        pieces: [piece("2026-08-03", "2026-08-05")],
        calendar: threeDays,
        bounds: year2026,
        employed: allYear,
        today: "2026-06-01",
      }).map(({ line }) => line),
    ).toEqual(["1 week in one go: booked, 3–5 Aug"]);
  });

  it("is cut down to the part of the Leave year employed, rounded down to a half day", () => {
    // From a Start date of 1 July 2026: 184 of 365 days, so 5 days come
    // to 2.52, rounded down to 2.5.
    const [joined] = requirementsOf({
      dayCount: undefined,
      rules: [aWeekInOneGo],
      pieces: [piece("2026-08-03", "2026-08-04", { startsAfternoon: true })],
      calendar,
      bounds: year2026,
      employed: { startDate: "2026-07-01", leavingDate: null },
      today: "2026-07-01",
    });

    expect(joined).toEqual({
      rule: aWeekInOneGo,
      state: "notYetBooked",
      length: { amount: 2.5, unit: "days" },
      cutDownFrom: { amount: 1, unit: "weeks" },
      madeUp:
        "The Start date, 1 Jul 2026, leaves 184 of the Leave year’s 365 days, so 1 week in one go is cut down to 2.5 days in one go, rounded down to the nearest half day.",
      line: "2.5 days in one go: not yet booked",
    });

    // To a Leaving date of 31 March 2026: 90 of 365 days, 1.23, so 1 day,
    // which Monday 2 March meets.
    expect(
      requirementsOf({
        dayCount: undefined,
        rules: [aWeekInOneGo],
        pieces: [piece("2026-03-02", "2026-03-02")],
        calendar,
        bounds: year2026,
        employed: { startDate: "2020-01-06", leavingDate: "2026-03-31" },
        today: "2026-02-01",
      }).map(({ line, madeUp }) => ({ line, madeUp })),
    ).toEqual([
      {
        line: "1 day in one go: booked, 2 Mar",
        madeUp:
          "The Leaving date, 31 Mar 2026, leaves 90 of the Leave year’s 365 days, so 1 week in one go is cut down to 1 day in one go, rounded down to the nearest half day.",
      },
    ]);
  });

  it("doesn't apply where the part of the Leave year employed can't fit its Block", () => {
    const judged = (
      employed: { startDate: string; leavingDate: string | null },
      closures: Record<string, string | null> = {},
    ) =>
      requirementsOf({
        dayCount: undefined,
        rules: [
          {
            kind: "requirement",
            id: "four-weeks",
            length: { amount: 4, unit: "weeks" },
          },
        ],
        pieces: [],
        calendar: { ...calendar, closures },
        bounds: year2026,
        employed,
        today: "2026-12-14",
      });

    // From 14 December: 18 days, 20 days cut to 0.98, so 0.5 day, but a
    // Closure covers every Working day of them.
    const closed: Record<string, string | null> = {};
    for (let day = 14; day <= 31; day++) closed[`2026-12-${day}`] = null;
    expect(
      judged({ startDate: "2026-12-14", leavingDate: null }, closed),
    ).toEqual([]);
    // From 30 December: 2 days, 20 days cut to 0.11, so nothing.
    expect(judged({ startDate: "2026-12-30", leavingDate: null })).toEqual([]);
    // Leaving before the Leave year: none of it.
    expect(
      judged({ startDate: "2020-01-06", leavingDate: "2025-12-31" }),
    ).toEqual([]);
    // Without the Closure, the 0.5 day applies.
    expect(
      judged({ startDate: "2026-12-14", leavingDate: null }).map(
        ({ line }) => line,
      ),
    ).toEqual(["0.5 days in one go: not yet booked"]);
  });
});

describe("a Requirement and a Waiting period", () => {
  // Six months from Saturday 1 November 2025, so earning from 1 May 2026.
  const waiting = (
    variant: "nothingUntilEnd" | "creditedAtEnd",
    leavingDate: string | null = null,
  ) => ({
    startDate: "2025-11-01",
    leavingDate,
    waitingPeriod: { length: 6, unit: "months" as const, variant },
  });
  const judged = (
    employed: ReturnType<typeof waiting>,
    { rules = [aWeekInOneGo], bounds = year2026 } = {},
  ) =>
    requirementsOf({
      dayCount: undefined,
      rules,
      pieces: [],
      calendar,
      bounds,
      employed,
      today: "2026-01-05",
    }).map(({ line, madeUp }) => ({ line, madeUp }));

  it("is cut down to the days after one in which nothing is earned, naming it", () => {
    // 245 of 365 days, so 5 days come to 3.36, rounded down to 3.
    expect(judged(waiting("nothingUntilEnd"))).toEqual([
      {
        line: "3 days in one go: not yet booked",
        madeUp:
          "The day after the Waiting period, 1 May 2026, leaves 245 of the Leave year’s 365 days, so 1 week in one go is cut down to 3 days in one go, rounded down to the nearest half day.",
      },
    ]);
    // And to a Leaving date of 30 September: 153 days, 2.1, so 2.
    expect(judged(waiting("nothingUntilEnd", "2026-09-30"))).toEqual([
      {
        line: "2 days in one go: not yet booked",
        madeUp:
          "The day after the Waiting period, 1 May 2026, and the Leaving date, 30 Sep 2026, leave 153 of the Leave year’s 365 days, so 1 week in one go is cut down to 2 days in one go, rounded down to the nearest half day.",
      },
    ]);
  });

  it("isn't changed by one credited when it ends", () => {
    expect(judged(waiting("creditedAtEnd"))).toEqual([
      { line: "1 week in one go: not yet booked", madeUp: undefined },
    ]);
  });

  it("doesn't apply where nothing is earned all Leave year, or for too little of its Season", () => {
    // Japan's first part year: from 1 November to 30 April, all of it waited.
    expect(
      judged(waiting("nothingUntilEnd"), {
        bounds: { start: "2025-05-01", end: "2026-04-30" },
      }),
    ).toEqual([]);
    // One cut short by the Leaving date never ends.
    expect(judged(waiting("nothingUntilEnd", "2026-03-31"))).toEqual([]);
    // Of a Season to Monday 4 May, Friday and Monday are after it: 2
    // Working days, less than the 3 it's cut down to.
    expect(
      judged(waiting("nothingUntilEnd"), {
        rules: [
          {
            ...aWeekInOneGo,
            season: { from: { day: 1, month: 3 }, to: { day: 4, month: 5 } },
          },
        ],
      }),
    ).toEqual([]);
  });

  it("changes nothing in the Leave years after it ends", () => {
    expect(
      judged(waiting("nothingUntilEnd"), {
        bounds: { start: "2027-01-01", end: "2027-12-31" },
      }),
    ).toEqual([
      { line: "1 week in one go: not yet booked", madeUp: undefined },
    ]);
  });
});

describe("new Time off or a change, against the Requirements", () => {
  const judged = (
    pieces: SchedulingPiece[],
    change: {
      removing?: string;
      adding?: {
        firstDay: string;
        lastDay: string;
        startsAfternoon: boolean;
        endsMorning: boolean;
      };
    },
  ) =>
    requirementChangesOf({
      dayCount: undefined,
      rules: [aWeekInOneGo, fourWeeksAtMost],
      pieces,
      calendar,
      leaveYears: yearsFrom({ day: 1, month: 1 }),
      employed: allYear,
      today: "2026-06-01",
      ...change,
    });
  const week = {
    firstDay: "2026-08-03",
    lastDay: "2026-08-07",
    startsAfternoon: false,
    endsMorning: false,
  };

  it("meets a Requirement not yet booked, in a neutral line", () => {
    expect(judged([], { adding: week })).toEqual({
      meets: ["Meets 1 week in one go."],
      unbooks: [],
    });
    // Touching what's there, judged on the whole Block: 2 + 3 days.
    expect(
      judged([piece("2026-07-30", "2026-07-31")], {
        adding: { ...week, lastDay: "2026-08-05" },
      }).meets,
    ).toEqual(["Meets 1 week in one go."]);
  });

  it("says nothing of a Requirement already booked, or one it doesn't meet", () => {
    expect(
      judged([piece("2026-09-07", "2026-09-11")], { adding: week }),
    ).toEqual({ meets: [], unbooks: [] });
    expect(judged([], { adding: { ...week, lastDay: "2026-08-04" } })).toEqual({
      meets: [],
      unbooks: [],
    });
  });

  it("warns when cancelling or cutting puts a booked Requirement back to not yet booked", () => {
    const booked = piece("2026-08-03", "2026-08-07");
    const unbooked = {
      meets: [],
      unbooks: ["1 week in one go goes back to not yet booked."],
    };

    expect(judged([booked], { removing: booked.id })).toEqual(unbooked);
    expect(
      judged([booked], {
        removing: booked.id,
        adding: { ...week, lastDay: "2026-08-06" },
      }),
    ).toEqual(unbooked);
    // Cut but still a week, or with another Block that meets it, nothing.
    expect(
      judged([booked], {
        removing: booked.id,
        adding: { ...week, firstDay: "2026-08-02" },
      }),
    ).toEqual({ meets: [], unbooks: [] });
    expect(
      judged([booked, piece("2026-09-07", "2026-09-11")], {
        removing: booked.id,
      }),
    ).toEqual({ meets: [], unbooks: [] });
  });
});

describe("a Requirement with a Season", () => {
  const judged = ({
    rules = [danishSummer],
    pieces = [],
    bounds = danish2025,
    employed = allYear,
    today,
  }: {
    rules?: SchedulingRule[];
    pieces?: SchedulingPiece[];
    bounds?: { start: string; end: string };
    employed?: { startDate: string; leavingDate: string | null };
    today: string;
  }) =>
    requirementsOf({
      dayCount: undefined,
      rules,
      pieces,
      calendar,
      bounds,
      employed,
      today,
    }).map(({ state, line }) => ({ state, line }));

  it("is met by a Block in Denmark's September, which counts in the next Leave year", () => {
    // Monday 7 to Friday 25 September 2026: 3 weeks, in the Leave year
    // from 1 September 2026, inside the Season of the year before.
    expect(
      judged({
        pieces: [piece("2026-09-07", "2026-09-25", { state: "requested" })],
        today: "2026-06-01",
      }),
    ).toEqual([
      {
        state: "booked",
        line: "3 weeks in one go between 1 May and 30 Sep: booked, 7–25 Sep",
      },
    ]);
    // Only its days inside the Season count: 14 September to 2 October
    // has 13 Working days by 30 September.
    expect(
      judged({
        pieces: [piece("2026-09-14", "2026-10-02")],
        today: "2026-06-01",
      }),
    ).toEqual([
      {
        state: "notYetBooked",
        line: "3 weeks in one go between 1 May and 30 Sep: not yet booked",
      },
    ]);
  });

  it("stays not yet met until its Season closes, past its Leave year's end", () => {
    const booked = [piece("2026-09-07", "2026-09-25")];

    expect(judged({ pieces: booked, today: "2026-09-30" })[0]!.state).toBe(
      "booked",
    );
    expect(judged({ today: "2026-09-30" })[0]!.state).toBe("notYetBooked");
    expect(judged({ pieces: booked, today: "2026-10-01" })[0]!.state).toBe(
      "met",
    );
    expect(judged({ today: "2026-10-01" })[0]!.state).toBe("unmet");
  });

  it("is met across 31 December, by a Season that opens in its Leave year", () => {
    const winter: SchedulingRule = {
      ...aWeekInOneGo,
      season: { from: { day: 1, month: 11 }, to: { day: 31, month: 3 } },
    };

    // Monday 1 to Friday 5 February 2027, for the Leave year 2026.
    expect(
      judged({
        rules: [winter],
        pieces: [piece("2027-02-01", "2027-02-05")],
        bounds: year2026,
        today: "2026-12-21",
      }),
    ).toEqual([
      {
        state: "booked",
        line: "1 week in one go between 1 Nov and 31 Mar: booked, 1–5 Feb",
      },
    ]);
  });

  it("doesn't apply where the employed part of its Season can't fit its Block", () => {
    // Joining on 15 September 2026, after the Leave year to 31 August.
    expect(
      judged({
        employed: { startDate: "2026-09-15", leavingDate: null },
        today: "2026-09-15",
      }),
    ).toEqual([]);
    // Leaving on 10 May 2026: 252 of 365 days cut 15 days to 10, but 1 to
    // 10 May has 6 Working days.
    expect(
      judged({
        employed: { startDate: "2020-01-06", leavingDate: "2026-05-10" },
        today: "2026-04-01",
      }),
    ).toEqual([]);
    // Joining on 1 June 2026: 92 of 365 days cut 15 days to 3.5, and June
    // to September has room.
    expect(
      judged({
        employed: { startDate: "2026-06-01", leavingDate: null },
        today: "2026-06-01",
      }),
    ).toEqual([
      {
        state: "notYetBooked",
        line: "3.5 days in one go between 1 May and 30 Sep: not yet booked",
      },
    ]);
  });
});

describe("a Requirement on the card", () => {
  const card = (
    bounds: { start: string; end: string },
    today: string,
    employed: RuleEmployment = allYear,
  ) =>
    cardRequirementsOf({
      dayCount: undefined,
      rules: [danishSummer],
      pieces: [piece("2026-09-07", "2026-09-25")],
      calendar,
      leaveYears: yearsFrom({ day: 1, month: 9 }),
      leaveYear: { year: Number(bounds.start.slice(0, 4)), bounds },
      employed,
      today,
    })
      .filter(asksForBlock)
      .map(({ line, forLeaveYearEnding, showsTwice }) => ({
        line,
        forLeaveYearEnding,
        showsTwice,
      }));
  const danish2026 = { start: "2026-09-01", end: "2027-08-31" };

  it("stays on the current card until its Season closes, each giving its Season's dates", () => {
    expect(card(danish2026, "2026-09-01")).toEqual([
      {
        line: "3 weeks in one go, 1 May–30 Sep 2026: booked, 7–25 Sep",
        showsTwice: true,
      },
      {
        line: "3 weeks in one go, 1 May–30 Sep 2027: not yet booked",
        showsTwice: true,
      },
    ]);
    expect(card(danish2025, "2026-09-01")).toEqual([]);
  });

  it("names the Leave year before where it shows for that one alone", () => {
    // Leaving on 15 October 2026, before the next summer.
    expect(
      card(danish2026, "2026-09-01", {
        startDate: "2020-01-06",
        leavingDate: "2026-10-15",
      }),
    ).toEqual([
      {
        line: "For the Leave year to 31 Aug 2026: 3 weeks in one go between 1 May and 30 Sep: booked, 7–25 Sep",
        forLeaveYearEnding: "2026-08-31",
      },
    ]);
  });

  it("then shows on its own year's card, as met or unmet", () => {
    expect(card(danish2026, "2026-10-01")).toEqual([
      {
        line: "3 weeks in one go between 1 May and 30 Sep: not yet booked",
      },
    ]);
    expect(card(danish2025, "2026-10-01")).toEqual([
      {
        line: "3 weeks in one go between 1 May and 30 Sep: met, 7–25 Sep",
      },
    ]);
    // In its own year, it's on its own card.
    expect(card(danish2025, "2026-06-01").map(({ line }) => line)).toEqual([
      "3 weeks in one go between 1 May and 30 Sep: booked, 7–25 Sep",
    ]);
  });
});

describe("new Time off, against a Requirement with a Season", () => {
  it("meets the Requirement of the Leave year before with days in its Season", () => {
    expect(
      requirementChangesOf({
        dayCount: undefined,
        rules: [danishSummer],
        pieces: [],
        calendar,
        leaveYears: yearsFrom({ day: 1, month: 9 }),
        employed: allYear,
        today: "2026-06-01",
        adding: {
          firstDay: "2026-09-07",
          lastDay: "2026-09-25",
          startsAfternoon: false,
          endsMorning: false,
        },
      }),
    ).toEqual({
      meets: ["Meets 3 weeks in one go between 1 May and 30 Sep."],
      unbooks: [],
    });
  });
});
