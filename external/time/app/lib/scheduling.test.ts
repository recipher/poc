// @vitest-environment node
import { describe, expect, it } from "vitest";

import { brokenLimitsOf, proposedLimitsOf } from "./limits.ts";
import {
  contradictionsOf,
  requirementChangesOf,
  cardRequirementsOf,
  requirementsOf,
  ruleText,
  rulesProblem,
  type SchedulingPiece,
  type SchedulingRule,
} from "./scheduling.ts";
import { seasonExampleText } from "./seasons.ts";
import type { WorkingCalendar } from "./working-days.ts";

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

/** Denmark's shortest Block: 1 week. */
const aWeekAtLeast: SchedulingRule = {
  kind: "shortestBlock",
  length: { amount: 1, unit: "weeks" },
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

describe("most in one Block", () => {
  it("is broken by two touching pieces that make one Block longer than it", () => {
    // Monday 3 to Friday 14 August, then Monday 17 August to Monday 31
    // August: 10 + 11 Working days, 4 weeks and 1 day in one Block.
    const first = piece("2026-08-03", "2026-08-14", { state: "recorded" });
    const second = piece("2026-08-17", "2026-08-31", { state: "recorded" });

    expect(
      brokenLimitsOf({
        rules: [fourWeeksAtMost],
        pieces: [first, second],
        calendar,
      }),
    ).toEqual([
      {
        rule: fourWeeksAtMost,
        firstDay: "2026-08-03",
        lastDay: "2026-08-31",
        timeOffIds: [first.id, second.id],
        agreed: false,
        line: "3–31 Aug is 4 weeks and 1 day in one Block, more than 4 weeks",
      },
    ]);
  });
});

describe("shortest Block", () => {
  it("is broken by a Block shorter than it, until a touching piece grows it to fit", () => {
    // Monday 7 to Wednesday 9 September: 3 Working days.
    const short = piece("2026-09-07", "2026-09-09", { state: "recorded" });

    expect(
      brokenLimitsOf({ rules: [aWeekAtLeast], pieces: [short], calendar }),
    ).toEqual([
      expect.objectContaining({
        timeOffIds: [short.id],
        line: "7–9 Sep is 3 days in one Block, less than 1 week",
      }),
    ]);
    // Thursday 10 and Friday 11 make it 5, a week.
    expect(
      brokenLimitsOf({
        rules: [aWeekAtLeast],
        pieces: [short, piece("2026-09-10", "2026-09-11")],
        calendar,
      }),
    ).toEqual([]);
  });

  it("counts Holidays inside a Block as nothing, and a Half day as half", () => {
    // Monday 9 to Friday 13 November, Armistice Day on the Wednesday:
    // 4 Working days; and Monday 16 November ending in the morning.
    expect(
      brokenLimitsOf({
        rules: [aWeekAtLeast],
        pieces: [
          piece("2026-11-09", "2026-11-13"),
          piece("2026-11-23", "2026-11-23", { endsMorning: true }),
        ],
        calendar,
      }).map(({ line }) => line),
    ).toEqual([
      "9–13 Nov is 4 days in one Block, less than 1 week, agreed when it was approved",
      "23 Nov is 0.5 days in one Block, less than 1 week, agreed when it was approved",
    ]);
  });

  it("is broken by a Half day left working, which splits a Block", () => {
    // Monday 7 to Thursday 10 September, the Thursday ending in the
    // morning, then Friday 11: its morning only is covered.
    expect(
      brokenLimitsOf({
        rules: [aWeekAtLeast],
        pieces: [
          piece("2026-09-07", "2026-09-10", { endsMorning: true }),
          piece("2026-09-11", "2026-09-11"),
        ],
        calendar,
      }).map(({ firstDay, lastDay }) => [firstDay, lastDay]),
    ).toEqual([
      ["2026-09-07", "2026-09-10"],
      ["2026-09-11", "2026-09-11"],
    ]);
  });
});

describe("a rule's length", () => {
  it("in days counts the Block's Working days", () => {
    const rule: SchedulingRule = {
      kind: "mostInOneBlock",
      length: { amount: 12, unit: "days" },
    };

    expect(
      brokenLimitsOf({
        rules: [rule],
        pieces: [piece("2026-08-03", "2026-08-19", { state: "recorded" })],
        calendar,
      }).map(({ line }) => line),
    ).toEqual(["3–19 Aug is 13 days in one Block, more than 12 days"]);
    expect(
      brokenLimitsOf({
        rules: [rule],
        pieces: [piece("2026-08-03", "2026-08-18", { state: "recorded" })],
        calendar,
      }),
    ).toEqual([]);
  });

  it("in weeks is the days the Worker's Working pattern on the Block's first day works a week, averaged over its cycle", () => {
    // A fortnightly cycle of Monday to Wednesday, then Monday to
    // Thursday: 3.5 days a week, from 1 June 2026; full-time before.
    const partTime: WorkingCalendar = {
      ...calendar,
      patterns: [
        {
          id: "pattern",
          from: "2026-06-01",
          weeks: 2,
          minutes: [
            ...[450, 450, 450, 0, 0, 0, 0],
            ...[450, 450, 450, 450, 0, 0, 0],
          ],
        },
      ],
    };
    const rule: SchedulingRule = {
      kind: "mostInOneBlock",
      length: { amount: 2, unit: "weeks" },
    };

    // Monday 1 June to Friday 19 June: 3 + 4 + 3 = 10 Working days, more
    // than 7, 2 weeks and 3 days at 3.5 a week.
    expect(
      brokenLimitsOf({
        rules: [rule],
        pieces: [piece("2026-06-01", "2026-06-19", { state: "recorded" })],
        calendar: partTime,
      }).map(({ line }) => line),
    ).toEqual([
      "1–19 Jun is 2 weeks and 3 days in one Block, more than 2 weeks",
    ]);
    // Before the pattern, a week is 5 days: 10 days is 2 weeks.
    expect(
      brokenLimitsOf({
        rules: [rule],
        pieces: [piece("2026-05-04", "2026-05-15", { state: "recorded" })],
        calendar: partTime,
      }),
    ).toEqual([]);
  });
});

describe("a broken Limit", () => {
  it("is agreed when every piece of its Block is Approved, broken while any is Requested or Recorded", () => {
    const approved = piece("2026-08-03", "2026-08-28");
    const grown = piece("2026-08-31", "2026-09-01", { state: "requested" });

    const agreed = brokenLimitsOf({
      rules: [fourWeeksAtMost],
      pieces: [approved, piece("2026-08-31", "2026-08-31")],
      calendar,
    });
    expect(agreed).toEqual([
      expect.objectContaining({
        agreed: true,
        line: "3–31 Aug is 4 weeks and 1 day in one Block, more than 4 weeks, agreed when it was approved",
      }),
    ]);
    // A later Requested piece growing it shows it broken until approved.
    expect(
      brokenLimitsOf({
        rules: [fourWeeksAtMost],
        pieces: [approved, grown],
        calendar,
      }),
    ).toEqual([
      expect.objectContaining({
        agreed: false,
        timeOffIds: [approved.id, grown.id],
        line: "3 Aug – 1 Sep is 4 weeks and 2 days in one Block, more than 4 weeks",
      }),
    ]);
    // Recorded Time off was never agreed.
    expect(
      brokenLimitsOf({
        rules: [fourWeeksAtMost],
        pieces: [piece("2026-08-03", "2026-08-31", { state: "recorded" })],
        calendar,
      }),
    ).toEqual([expect.objectContaining({ agreed: false })]);
  });

  it("is none for a Block that keeps to the rules, or without rules", () => {
    const pieces = [piece("2026-08-03", "2026-08-28")];
    expect(
      brokenLimitsOf({ rules: [fourWeeksAtMost], pieces, calendar }),
    ).toEqual([]);
    expect(brokenLimitsOf({ rules: [], pieces, calendar })).toEqual([]);
  });
});

describe("proposed new Time off", () => {
  /** France's most in one Block, in Time's days: 24. */
  const twentyFourAtMost: SchedulingRule = {
    kind: "mostInOneBlock",
    length: { amount: 24, unit: "days" },
  };
  /** A proposal, whole days. */
  const proposal = (firstDay: string, lastDay: string) => ({
    firstDay,
    lastDay,
    startsAfternoon: false,
    endsMorning: false,
  });

  it("touching an existing Block is judged on the whole Block", () => {
    // 3 to 21 August, Assumption Day a Saturday: 15 Working days, Approved.
    // Then 24 August to 11 September asked for: 15 more, 30 in one Block.
    const pieces = [piece("2026-08-03", "2026-08-21")];

    expect(
      proposedLimitsOf({
        rules: [twentyFourAtMost],
        pieces,
        proposed: proposal("2026-08-24", "2026-09-11"),
        calendar,
        today: "2026-01-01",
      }),
    ).toEqual(["3 Aug – 11 Sep is 30 days in one Block, more than 24 days"]);
    // On its own, the second 15 days keeps to it.
    expect(
      proposedLimitsOf({
        rules: [twentyFourAtMost],
        pieces: [],
        proposed: proposal("2026-08-24", "2026-09-11"),
        calendar,
        today: "2026-01-01",
      }),
    ).toEqual([]);
  });

  it("names only the Limits its own Block breaks, never agreed", () => {
    // An agreed Block that breaks the Limit, apart from the proposal.
    const pieces = [piece("2026-06-01", "2026-07-31")];

    expect(
      proposedLimitsOf({
        rules: [twentyFourAtMost, aWeekAtLeast],
        pieces,
        proposed: proposal("2026-08-24", "2026-08-25"),
        calendar,
        today: "2026-01-01",
      }),
    ).toEqual(["24–25 Aug is 2 days in one Block, less than 1 week"]);
    // Growing it, the proposal is judged with it, and not agreed.
    expect(
      proposedLimitsOf({
        rules: [twentyFourAtMost],
        pieces,
        proposed: proposal("2026-08-03", "2026-08-07"),
        calendar,
        today: "2026-01-01",
      }),
    ).toEqual(["1 Jun – 7 Aug is 50 days in one Block, more than 24 days"]);
  });
});

describe("notice", () => {
  /** Denmark's notice otherwise: 1 month. */
  const aMonthsNotice: SchedulingRule = {
    kind: "notice",
    length: { amount: 1, unit: "months" },
  };
  /** A piece, all of it given on `givenOn`. */
  const given = (
    firstDay: string,
    lastDay: string,
    givenOn: string,
    state: "requested" | "approved" | "recorded" = "requested",
  ) => ({
    ...piece(firstDay, lastDay, { state }),
    given: [{ firstDay, lastDay, givenOn }],
  });
  const lines = (rules: SchedulingRule[], pieces: SchedulingPiece[]) =>
    brokenLimitsOf({ rules, pieces, calendar }).map(({ line }) => line);

  it("is judged per group of days given, from that day to its first day, in calendar time", () => {
    // Monday 1 to Friday 19 June, asked for on Monday 11 May: 3 weeks.
    const asked = given("2026-06-01", "2026-06-19", "2026-05-11");

    expect(
      brokenLimitsOf({ rules: [aMonthsNotice], pieces: [asked], calendar }),
    ).toEqual([
      {
        rule: aMonthsNotice,
        firstDay: "2026-06-01",
        lastDay: "2026-06-19",
        timeOffIds: [asked.id],
        agreed: false,
        line: "1–19 Jun was asked for 3 weeks ahead, less than 1 month’s notice",
      },
    ]);
    // Asked for on 1 May, a month ahead, it keeps to it.
    expect(
      lines([aMonthsNotice], [given("2026-06-01", "2026-06-19", "2026-05-01")]),
    ).toEqual([]);
  });

  it("counts months as a Carry-over's expiry does", () => {
    // A month from 31 January is 28 February, so Monday 1 March 2027 has
    // a month's notice; Friday 26 February hasn't.
    expect(
      lines([aMonthsNotice], [given("2027-03-01", "2027-03-05", "2027-01-31")]),
    ).toEqual([]);
    expect(
      lines([aMonthsNotice], [given("2027-02-26", "2027-03-05", "2027-01-31")]),
    ).toEqual([
      "26 Feb – 5 Mar was asked for 3 weeks and 5 days ahead, less than 1 month’s notice",
    ]);
    // In a leap year, 29 February.
    expect(
      lines([aMonthsNotice], [given("2028-02-29", "2028-03-03", "2028-01-31")]),
    ).toEqual([]);
    expect(
      lines([aMonthsNotice], [given("2028-02-28", "2028-03-03", "2028-01-31")]),
    ).toHaveLength(1);
  });

  it("says how far ahead in the rule's unit", () => {
    const tenDays: SchedulingRule = {
      kind: "notice",
      length: { amount: 10, unit: "days" },
    };
    const threeMonths: SchedulingRule = {
      kind: "notice",
      length: { amount: 3, unit: "months" },
    };

    expect(
      lines([tenDays], [given("2026-06-09", "2026-06-12", "2026-06-01")]),
    ).toEqual([
      "9–12 Jun was asked for 8 days ahead, less than 10 days’ notice",
    ]);
    expect(
      lines([threeMonths], [given("2026-05-20", "2026-05-22", "2026-03-01")]),
    ).toEqual([
      "20–22 May was asked for 2 months and 19 days ahead, less than 3 months’ notice",
    ]);
  });

  it("judges each group of days given on its own, from its first Working day", () => {
    // Monday 8 to Friday 19 June asked for on 1 April; then on Thursday 18
    // June, Saturday 20 to Tuesday 23 June added: its Working days, 22
    // and 23 June, were asked for 4 days ahead.
    const changed = {
      ...piece("2026-06-08", "2026-06-23"),
      given: [
        {
          firstDay: "2026-06-08",
          lastDay: "2026-06-19",
          givenOn: "2026-04-01",
        },
        {
          firstDay: "2026-06-20",
          lastDay: "2026-06-23",
          givenOn: "2026-06-18",
        },
      ],
    };

    expect(lines([aMonthsNotice], [changed])).toEqual([
      "22–23 Jun was asked for 4 days ahead, less than 1 month’s notice, agreed when it was approved",
    ]);
  });

  it("doesn't judge days given on or after their first day", () => {
    expect(
      lines(
        [aMonthsNotice],
        [
          given("2026-06-01", "2026-06-05", "2026-06-01", "recorded"),
          given("2026-06-08", "2026-06-12", "2026-06-15", "recorded"),
        ],
      ),
    ).toEqual([]);
  });

  it("is agreed when its Time off is Approved", () => {
    expect(
      lines(
        [aMonthsNotice],
        [given("2026-06-01", "2026-06-05", "2026-05-25", "approved")],
      ),
    ).toEqual([
      "1–5 Jun was asked for 1 week ahead, less than 1 month’s notice, agreed when it was approved",
    ]);
  });

  describe("on proposed new Time off", () => {
    const proposal = (firstDay: string, lastDay: string) => ({
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    });

    it("is judged from today, unless it's backdated", () => {
      expect(
        proposedLimitsOf({
          rules: [aMonthsNotice],
          pieces: [],
          proposed: proposal("2026-06-01", "2026-06-19"),
          calendar,
          today: "2026-05-11",
        }),
      ).toEqual([
        "1–19 Jun is asked for 3 weeks ahead, less than 1 month’s notice",
      ]);
      expect(
        proposedLimitsOf({
          rules: [aMonthsNotice],
          pieces: [],
          proposed: proposal("2026-06-01", "2026-06-19"),
          calendar,
          today: "2026-06-01",
        }),
      ).toEqual([]);
    });

    it("judges only the days a change adds, from the day of the change", () => {
      // 8 to 19 June, asked for on 1 June with too little notice.
      const asked = given("2026-06-08", "2026-06-19", "2026-06-01");
      const change = (firstDay: string, lastDay: string, today: string) =>
        proposedLimitsOf({
          rules: [aMonthsNotice],
          pieces: [asked],
          proposed: proposal(firstDay, lastDay),
          replacing: asked.id,
          calendar,
          today,
        });

      expect(change("2026-06-08", "2026-06-23", "2026-06-18")).toEqual([
        "The 2 days added, 22–23 Jun, are asked for 4 days ahead, less than 1 month’s notice.",
      ]);
      expect(change("2026-06-05", "2026-06-19", "2026-06-01")).toEqual([
        "The 1 day added, 5 Jun, is asked for 4 days ahead, less than 1 month’s notice.",
      ]);
      // Giving days back never breaks it, nor does adding none.
      expect(change("2026-06-10", "2026-06-12", "2026-06-09")).toEqual([]);
      expect(change("2026-06-08", "2026-06-21", "2026-06-09")).toEqual([]);
    });

    it("judges a change's Blocks as the change leaves them", () => {
      const asked = given("2026-06-08", "2026-06-19", "2026-04-01");

      expect(
        proposedLimitsOf({
          rules: [aWeekAtLeast],
          pieces: [asked],
          proposed: proposal("2026-06-08", "2026-06-09"),
          replacing: asked.id,
          calendar,
          today: "2026-05-01",
        }),
      ).toEqual(["8–9 Jun is 2 days in one Block, less than 1 week"]);
    });
  });
});

describe("a rule's card sentence", () => {
  it("states the rule, never whose it is", () => {
    expect(ruleText(fourWeeksAtMost)).toBe("At most 4 weeks in one Block");
    expect(ruleText(aWeekAtLeast)).toBe("At least 1 week in one Block");
    expect(ruleText(aWeekInOneGo)).toBe("1 week in one go");
    expect(
      ruleText({
        kind: "shortestBlock",
        length: { amount: 2.5, unit: "days" },
      }),
    ).toBe("At least 2.5 days in one Block");
    expect(
      ruleText({ kind: "notice", length: { amount: 1, unit: "months" } }),
    ).toBe("1 month’s notice");
    expect(
      ruleText({ kind: "notice", length: { amount: 3, unit: "months" } }),
    ).toBe("3 months’ notice");
    expect(
      ruleText({ kind: "notice", length: { amount: 2, unit: "weeks" } }),
    ).toBe("2 weeks’ notice");
    expect(
      ruleText({ kind: "notice", length: { amount: 1, unit: "days" } }),
    ).toBe("1 day’s notice");
  });
});

describe("a list of rules", () => {
  it("refuses a second Limit of the same kind, and malformed lengths", () => {
    expect(rulesProblem([])).toBeUndefined();
    expect(rulesProblem([fourWeeksAtMost, aWeekAtLeast])).toBeUndefined();
    expect(rulesProblem([fourWeeksAtMost, fourWeeksAtMost])).toBe("duplicate");
    for (const length of [
      { amount: 0, unit: "days" as const },
      { amount: 1.5, unit: "weeks" as const },
      { amount: 1.25, unit: "days" as const },
      { amount: Number.NaN, unit: "days" as const },
      { amount: 53, unit: "weeks" as const },
    ]) {
      expect(rulesProblem([{ kind: "shortestBlock", length }])).toBe("length");
    }
  });

  it("refuses a second untied notice, and notice that isn't whole days, weeks or months", () => {
    const notice = (amount: number, unit: "days" | "weeks" | "months") =>
      ({ kind: "notice", length: { amount, unit } }) as const;

    expect(
      rulesProblem([notice(1, "months"), fourWeeksAtMost]),
    ).toBeUndefined();
    expect(rulesProblem([notice(1, "months"), notice(3, "weeks")])).toBe(
      "duplicate",
    );
    for (const length of [
      notice(0.5, "days"),
      notice(0, "months"),
      notice(13, "months"),
      notice(1.5, "months"),
    ]) {
      expect(rulesProblem([length])).toBe("length");
    }
    // Months are notice's alone.
    expect(
      rulesProblem([
        {
          kind: "shortestBlock",
          length: { amount: 1, unit: "months" },
        } as unknown as SchedulingRule,
      ]),
    ).toBe("length");
  });

  it("notes a shortest Block longer than the most in one Block, without refusing it", () => {
    const tooLong: SchedulingRule = {
      kind: "shortestBlock",
      length: { amount: 5, unit: "weeks" },
    };

    expect(contradictionsOf([fourWeeksAtMost, tooLong])).toEqual([
      "The shortest Block, 5 weeks, is longer than the most in one Block, 4 weeks: every Block breaks one of them.",
    ]);
    expect(rulesProblem([fourWeeksAtMost, tooLong])).toBeUndefined();
    expect(contradictionsOf([fourWeeksAtMost, aWeekAtLeast])).toEqual([]);
  });

  it("takes any number of Requirements, each with an id of its own", () => {
    const twoWeeks: SchedulingRule = {
      kind: "requirement",
      id: "two-weeks",
      length: { amount: 2, unit: "weeks" },
    };

    expect(
      rulesProblem([aWeekInOneGo, twoWeeks, fourWeeksAtMost]),
    ).toBeUndefined();
    expect(rulesProblem([aWeekInOneGo, { ...twoWeeks, id: "a-week" }])).toBe(
      "requirement",
    );
    expect(rulesProblem([{ ...twoWeeks, id: " " }])).toBe("requirement");
  });

  it("notes a Requirement longer than the most in one Block, without refusing it", () => {
    const fiveWeeks: SchedulingRule = {
      kind: "requirement",
      id: "five-weeks",
      length: { amount: 5, unit: "weeks" },
    };

    expect(
      contradictionsOf([fourWeeksAtMost, fiveWeeks, aWeekInOneGo]),
    ).toEqual([
      "5 weeks in one go is longer than the most in one Block, 4 weeks: no Block can meet it without breaking that.",
    ]);
    expect(rulesProblem([fourWeeksAtMost, fiveWeeks])).toBeUndefined();
  });
});

/** Belgium's 1 week at any time. */
const aWeekInOneGo: SchedulingRule = {
  kind: "requirement",
  id: "a-week",
  length: { amount: 1, unit: "weeks" },
};

/** The Leave year 2026, a calendar year, as Belgium's is. */
const year2026 = { start: "2026-01-01", end: "2026-12-31" };

/** Employed all of 2026 and after. */
const allYear = { startDate: "2020-01-06", leavingDate: null };

describe("a Requirement", () => {
  it("is not yet booked until Standing Time off would meet it, then booked with the Block that does", () => {
    expect(
      requirementsOf({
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
      rules: [aWeekInOneGo, fourWeeksAtMost],
      pieces,
      calendar,
      leaveYear: { day: 1, month: 1 },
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

/** Denmark's 3 weeks in one go between 1 May and 30 September. */
const danishSummer: SchedulingRule = {
  kind: "requirement",
  id: "danish-summer",
  length: { amount: 3, unit: "weeks" },
  season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
};

/** France's 2 weeks in one go between 1 May and 31 October. */
const frenchSummer: SchedulingRule = {
  kind: "requirement",
  id: "french-summer",
  length: { amount: 2, unit: "weeks" },
  season: { from: { day: 1, month: 5 }, to: { day: 31, month: 10 } },
};

/** Denmark's Leave year from 1 September 2025, whose Season is 2026's summer. */
const danish2025 = { start: "2025-09-01", end: "2026-08-31" };

describe("a Season", () => {
  it("is part of the Requirement's card sentence", () => {
    expect(ruleText(danishSummer)).toBe(
      "3 weeks in one go between 1 May and 30 Sep",
    );
    expect(ruleText(frenchSummer)).toBe(
      "2 weeks in one go between 1 May and 31 Oct",
    );
  });

  it("is refused for a whole year, or a day that isn't one, 29 February included", () => {
    const between = (
      from: [number, number],
      to: [number, number],
    ): SchedulingRule => ({
      ...frenchSummer,
      season: {
        from: { day: from[0], month: from[1] },
        to: { day: to[0], month: to[1] },
      },
    });

    expect(rulesProblem([danishSummer, frenchSummer])).toBeUndefined();
    // Across 31 December, or a Season of one day, is a Season.
    expect(rulesProblem([between([1, 11], [31, 3])])).toBeUndefined();
    expect(rulesProblem([between([1, 5], [1, 5])])).toBeUndefined();
    for (const season of [
      between([1, 1], [31, 12]),
      between([1, 9], [31, 8]),
      between([1, 3], [28, 2]),
      between([29, 2], [30, 9]),
      between([1, 5], [29, 2]),
      between([31, 4], [30, 9]),
      between([1, 13], [30, 9]),
      between([0, 5], [30, 9]),
    ]) {
      expect(rulesProblem([season])).toBe("season");
    }
  });

  it("shorter than its Block in calendar days draws a note, never a refusal", () => {
    const fortnight: SchedulingRule = {
      ...danishSummer,
      season: { from: { day: 1, month: 7 }, to: { day: 14, month: 7 } },
    };

    expect(contradictionsOf([fortnight])).toEqual([
      "3 weeks in one go between 1 Jul and 14 Jul has a Season of 14 days, shorter than its Block: no Block can meet it.",
    ]);
    expect(rulesProblem([fortnight])).toBeUndefined();
    expect(contradictionsOf([danishSummer])).toEqual([]);
  });

  it("is shown in dates for the Leave year open now, the one it opens in", () => {
    expect(
      seasonExampleText(
        { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
        { day: 1, month: 9 },
        "2026-12-21",
      ),
    ).toBe("For the Leave year from 1 Sep 2026: 1 May–30 Sep 2027");
    expect(
      seasonExampleText(
        { from: { day: 1, month: 11 }, to: { day: 31, month: 3 } },
        { day: 1, month: 1 },
        "2026-12-21",
      ),
    ).toBe("For the Leave year from 1 Jan 2026: 1 Nov 2026 – 31 Mar 2027");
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
    requirementsOf({ rules, pieces, calendar, bounds, employed, today }).map(
      ({ state, line }) => ({ state, line }),
    );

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
  const card = (bounds: { start: string; end: string }, today: string) =>
    cardRequirementsOf({
      rules: [danishSummer],
      pieces: [piece("2026-09-07", "2026-09-25")],
      calendar,
      bounds,
      employed: allYear,
      today,
    }).map(({ line, forLeaveYearEnding }) => ({ line, forLeaveYearEnding }));
  const danish2026 = { start: "2026-09-01", end: "2027-08-31" };

  it("stays on the current card, naming its year, until its Season closes", () => {
    expect(card(danish2026, "2026-09-01")).toEqual([
      {
        line: "For the Leave year to 31 Aug 2026: 3 weeks in one go between 1 May and 30 Sep: booked, 7–25 Sep",
        forLeaveYearEnding: "2026-08-31",
      },
      {
        line: "3 weeks in one go between 1 May and 30 Sep: not yet booked",
        forLeaveYearEnding: undefined,
      },
    ]);
    expect(card(danish2025, "2026-09-01")).toEqual([]);
  });

  it("then shows on its own year's card, as met or unmet", () => {
    expect(card(danish2026, "2026-10-01")).toEqual([
      {
        line: "3 weeks in one go between 1 May and 30 Sep: not yet booked",
        forLeaveYearEnding: undefined,
      },
    ]);
    expect(card(danish2025, "2026-10-01")).toEqual([
      {
        line: "3 weeks in one go between 1 May and 30 Sep: met, 7–25 Sep",
        forLeaveYearEnding: undefined,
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
        rules: [danishSummer],
        pieces: [],
        calendar,
        leaveYear: { day: 1, month: 9 },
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
