// @vitest-environment node
import { describe, expect, it } from "vitest";

import { brokenLimitsOf, proposedLimitsOf } from "./limits.ts";
import {
  ruleText,
  rulesProblem,
  type SchedulingRule,
  withoutOrphanedNotice,
} from "./scheduling.ts";
import type { WorkingCalendar } from "./working-days.ts";
import { yearsFrom } from "../test/leave-years.ts";

// Denmark complete: 3 weeks in one go between 1 May and 30 September,
// at least 1 week in one Block, 3 months' notice for the 3 weeks and 1
// month otherwise.

/** Denmark's 3 weeks in one go between 1 May and 30 September. */
const danishSummer: SchedulingRule = {
  kind: "requirement",
  id: "danish-summer",
  length: { amount: 3, unit: "weeks" },
  season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
};

/** Belgium's 1 week at any time. */
const aWeekInOneGo: SchedulingRule = {
  kind: "requirement",
  id: "a-week",
  length: { amount: 1, unit: "weeks" },
};

/** Denmark's 3 months' notice, for the summer holiday. */
const summerNotice: SchedulingRule = {
  kind: "notice",
  length: { amount: 3, unit: "months" },
  tiedTo: "danish-summer",
};

/** Denmark's 1 month's notice otherwise. */
const aMonthsNotice: SchedulingRule = {
  kind: "notice",
  length: { amount: 1, unit: "months" },
};

const denmark = [danishSummer, summerNotice, aMonthsNotice];

describe("a notice tied to a Requirement, in words", () => {
  it("reads for the Requirement's Block, and the untied one otherwise", () => {
    expect(ruleText(summerNotice, denmark)).toBe(
      "3 months’ notice for the 3 weeks between 1 May and 30 Sep",
    );
    expect(ruleText(aMonthsNotice, denmark)).toBe("1 month’s notice otherwise");
    // Without a tied one, the untied one is just notice.
    expect(ruleText(aMonthsNotice, [danishSummer, aMonthsNotice])).toBe(
      "1 month’s notice",
    );
    // A Requirement with no Season is named by its length in one go.
    expect(
      ruleText({ ...summerNotice, tiedTo: "a-week" }, [aWeekInOneGo]),
    ).toBe("3 months’ notice for the 1 week in one go");
  });
});

describe("a list of rules with tied notice", () => {
  it("takes one untied notice and one tied to each Requirement", () => {
    expect(rulesProblem(denmark)).toBeUndefined();
    expect(
      rulesProblem([
        danishSummer,
        aWeekInOneGo,
        summerNotice,
        { ...aMonthsNotice, tiedTo: "a-week" },
        aMonthsNotice,
      ]),
    ).toBeUndefined();
  });

  it("refuses a second notice tied to the same Requirement", () => {
    expect(
      rulesProblem([danishSummer, summerNotice, { ...summerNotice }]),
    ).toBe("duplicate");
    expect(
      rulesProblem([
        danishSummer,
        summerNotice,
        { ...aMonthsNotice, tiedTo: "danish-summer" },
      ]),
    ).toBe("duplicate");
  });

  it("refuses a notice tied to a rule that isn't one of the Requirements", () => {
    expect(rulesProblem([summerNotice, aMonthsNotice])).toBe("tie");
  });

  it("removes the notice tied to a Requirement with the Requirement", () => {
    expect(withoutOrphanedNotice([summerNotice, aMonthsNotice])).toEqual([
      aMonthsNotice,
    ]);
    expect(withoutOrphanedNotice(denmark)).toEqual(denmark);
  });
});

// A Worker in Denmark on Monday to Friday, employed throughout, whose
// Leave year starts on 1 September.
const calendar: WorkingCalendar = {
  workingWeek: [1, 2, 3, 4, 5],
  holidays: {},
  closures: {},
  workedHolidays: {},
  floatingHolidays: {},
};
const judging = {
  leaveYears: yearsFrom({ day: 1, month: 9 }),
  employed: { startDate: "2020-01-06", leavingDate: null },
  today: "2026-01-15",
};

let ids = 0;
/** A piece of Standing Time off, all of it given on `givenOn`. */
const given = (
  firstDay: string,
  lastDay: string,
  givenOn: string,
  state: "requested" | "approved" | "recorded" = "requested",
) => ({
  id: `piece-${++ids}`,
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
  state,
  given: [{ firstDay, lastDay, givenOn }],
});

describe("notice tied to a Requirement", () => {
  const lines = (pieces: ReturnType<typeof given>[], rules = denmark) =>
    brokenLimitsOf({
      dayCount: undefined,
      rules,
      pieces,
      calendar,
      requirements: judging,
    }).map(({ line }) => line);

  it("holds for the Time off in the Block that meets its Requirement", () => {
    // Monday 6 to Friday 24 July 2026, 3 weeks in summer, asked for on 1
    // May: a month ahead is enough otherwise, but not for the summer.
    const summer = given("2026-07-06", "2026-07-24", "2026-05-01");

    expect(
      brokenLimitsOf({
        dayCount: undefined,
        rules: denmark,
        pieces: [summer],
        calendar,
        requirements: judging,
      }),
    ).toEqual([
      {
        rule: summerNotice,
        firstDay: "2026-07-06",
        lastDay: "2026-07-24",
        timeOffIds: [summer.id],
        agreed: false,
        line: "6–24 Jul was asked for 2 months and 5 days ahead, less than 3 months’ notice for the 3 weeks between 1 May and 30 Sep",
      },
    ]);
    // Asked for on 6 April, 3 months ahead, it keeps to it.
    expect(lines([given("2026-07-06", "2026-07-24", "2026-04-06")])).toEqual(
      [],
    );
  });

  it("goes by the length a part year cuts its Requirement down to", () => {
    // Employed from 2 March, halfway through the Leave year: 2 weeks in
    // July meet the summer Requirement, which 3 would for a whole one.
    const block = given("2026-07-06", "2026-07-17", "2026-06-01");
    const linesFor = (startDate: string) =>
      brokenLimitsOf({
        dayCount: undefined,
        rules: denmark,
        pieces: [block],
        calendar,
        requirements: {
          ...judging,
          employed: { startDate, leavingDate: null },
        },
      }).map(({ line }) => line);

    expect(linesFor("2020-01-06")).toEqual([]);
    expect(linesFor("2026-03-02")).toEqual([
      "6–17 Jul was asked for 1 month and 5 days ahead, less than 3 months’ notice for the 3 weeks between 1 May and 30 Sep",
    ]);
  });

  it("leaves the rest to the untied notice", () => {
    // A week in November, asked for 2 months ahead: enough otherwise.
    expect(lines([given("2026-11-02", "2026-11-06", "2026-09-01")])).toEqual(
      [],
    );
    // A week in June, too short to meet the summer Requirement, asked for
    // 18 days ahead.
    expect(lines([given("2026-06-01", "2026-06-05", "2026-05-14")])).toEqual([
      "1–5 Jun was asked for 2 weeks and 4 days ahead, less than 1 month’s notice otherwise",
    ]);
  });

  it("holds for each piece of the Block, and reads agreed once it's Approved", () => {
    // Two touching pieces make the summer's 3 weeks: the second, asked for
    // later, has too little notice for the summer, though a month's.
    const first = given("2026-07-06", "2026-07-17", "2026-03-02", "approved");
    const second = given("2026-07-20", "2026-07-24", "2026-05-04", "approved");

    expect(lines([first, second])).toEqual([
      "20–24 Jul was asked for 2 months and 16 days ahead, less than 3 months’ notice for the 3 weeks between 1 May and 30 Sep, agreed when it was approved",
    ]);
  });

  it("holds only for the earliest Block in the Season that meets it, the untied one for a second (#1088)", () => {
    // 3 weeks in July and 3 in August, both asked for on 25 May: July is
    // the summer holiday, short of 3 months; August is the rest, given
    // more than a month ahead.
    expect(
      lines([
        given("2026-07-06", "2026-07-24", "2026-05-25"),
        given("2026-08-03", "2026-08-21", "2026-05-25"),
      ]),
    ).toEqual([
      "6–24 Jul was asked for 1 month and 11 days ahead, less than 3 months’ notice for the 3 weeks between 1 May and 30 Sep",
    ]);
  });

  it("holds for nothing where no Block meets its Requirement", () => {
    // Two weeks in summer, short of the 3, asked for 5 weeks ahead.
    expect(lines([given("2026-07-06", "2026-07-17", "2026-06-01")])).toEqual(
      [],
    );
    // With no untied notice, the rest has none.
    expect(
      lines(
        [given("2026-06-01", "2026-06-05", "2026-05-25")],
        [danishSummer, summerNotice],
      ),
    ).toEqual([]);
  });
});

describe("proposed new Time off or a change, against tied notice", () => {
  const span = (firstDay: string, lastDay: string) => ({
    firstDay,
    lastDay,
    startsAfternoon: false,
    endsMorning: false,
  });
  const proposing = (
    proposed: ReturnType<typeof span>,
    today: string,
    {
      pieces = [],
      replacing,
    }: {
      pieces?: ReturnType<typeof given>[];
      replacing?: string;
    } = {},
  ) =>
    proposedLimitsOf({
      dayCount: undefined,
      rules: denmark,
      pieces,
      proposed,
      ...(replacing && { replacing }),
      calendar,
      leaveYears: judging.leaveYears,
      employed: judging.employed,
      today,
    });

  it("judges new Time off that meets the Requirement by its tied notice", () => {
    expect(proposing(span("2026-07-06", "2026-07-24"), "2026-05-01")).toEqual([
      "6–24 Jul is asked for 2 months and 5 days ahead, less than 3 months’ notice for the 3 weeks between 1 May and 30 Sep",
    ]);
    expect(proposing(span("2026-06-01", "2026-06-05"), "2026-05-14")).toEqual([
      "1–5 Jun is asked for 2 weeks and 4 days ahead, less than 1 month’s notice otherwise",
    ]);
  });

  it("judges the days a change adds by the notice the Block it makes holds", () => {
    // Two weeks in July given in March, grown on 4 May to the summer's 3.
    const fortnight = given("2026-07-06", "2026-07-17", "2026-03-02");

    expect(
      proposing(span("2026-07-06", "2026-07-24"), "2026-05-04", {
        pieces: [fortnight],
        replacing: fortnight.id,
      }),
    ).toEqual([
      "The 5 days added, 20–24 Jul, are asked for 2 months and 16 days ahead, less than 3 months’ notice for the 3 weeks between 1 May and 30 Sep.",
    ]);
  });
});
