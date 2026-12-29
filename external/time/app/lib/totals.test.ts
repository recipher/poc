// @vitest-environment node
import { describe, expect, it } from "vitest";

import { brokenLimitsOf } from "./limits.ts";
import { lastFitOf, requirementRemindersDue } from "./requirement-reminders.ts";
import {
  cardRequirementsOf,
  requirementChangesOf,
  requirementsOf,
} from "./requirements.ts";
import { shownProgressOf, totalRequirementOf } from "./totals.ts";
import {
  contradictionsOf,
  rulesProblem,
  ruleText,
  type SchedulingRule,
  totalOverAllowanceOf,
  type TotalRequirement,
  withoutOrphanedNotice,
} from "./scheduling.ts";
import type { WorkingCalendar } from "./working-days.ts";
import { yearsFrom } from "../test/leave-years.ts";

// Requirements of a total (ADR 0099): Denmark's 4 weeks in the Leave year, in
// however many pieces, beside its 3 weeks in one go in summer.

/** A Worker in Denmark on Monday to Friday. */
const calendar: WorkingCalendar = {
  workingWeek: [1, 2, 3, 4, 5],
  holidays: { "2026-05-14": "Ascension Day" },
  closures: {},
  workedHolidays: {},
  floatingHolidays: {},
};

/** The same Worker, on Monday to Wednesday from 1 June 2026. */
const threeDaysFromJune: WorkingCalendar = {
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

const fourWeeks: TotalRequirement = {
  kind: "total",
  id: "four-weeks",
  length: { amount: 4, unit: "weeks" },
};
const danishSummer: SchedulingRule = {
  kind: "requirement",
  id: "danish-summer",
  length: { amount: 3, unit: "weeks" },
  season: { from: { day: 1, month: 5 }, to: { day: 30, month: 9 } },
};
const summerNotice: SchedulingRule = {
  kind: "notice",
  length: { amount: 3, unit: "months" },
  tiedTo: "danish-summer",
};

/** Denmark's Leave year from 1 September 2025. */
const danish2025 = { start: "2025-09-01", end: "2026-08-31" };
const allYear = { startDate: "2020-01-06", leavingDate: null };

let ids = 0;
const piece = (
  firstDay: string,
  lastDay: string,
  half: { startsAfternoon?: boolean; endsMorning?: boolean } = {},
) => ({
  id: `piece-${++ids}`,
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
  state: "approved" as const,
  ...half,
});

/** How the total stands for Denmark's Leave year from 1 September 2025. */
const total = (
  pieces: ReturnType<typeof piece>[],
  over: Partial<Parameters<typeof totalRequirementOf>[0]> = {},
) =>
  totalRequirementOf({
    dayCount: undefined,
    rules: [fourWeeks],
    pieces,
    calendar,
    bounds: danish2025,
    employed: allYear,
    today: "2025-09-15",
    ...over,
  });
const line = (...args: Parameters<typeof total>) => total(...args)?.line;

describe("a total", () => {
  it("is worded the same everywhere", () => {
    expect(ruleText(fourWeeks)).toBe("4 weeks in the Leave year");
    expect(
      ruleText({ ...fourWeeks, length: { amount: 7.5, unit: "days" } }),
    ).toBe("7.5 days in the Leave year");
  });

  it("adds separate pieces up, saying how much is booked and still to book, until it's booked", () => {
    expect(line([])).toBe("4 weeks in the Leave year: not yet booked");

    // Two weeks in February and half of one in March.
    const some = [
      piece("2026-02-02", "2026-02-13"),
      piece("2026-03-02", "2026-03-04", { endsMorning: true }),
    ];
    expect(total(some)).toEqual({
      rule: fourWeeks,
      state: "notYetBooked",
      length: { amount: 4, unit: "weeks" },
      booked: 2.5,
      toBook: 1.5,
      line: "4 weeks in the Leave year: 2.5 weeks booked, 1.5 still to book",
    });

    expect(
      total([
        ...some,
        piece("2026-03-04", "2026-03-06", { startsAfternoon: true }),
        piece("2026-07-06", "2026-07-10"),
      ]),
    ).toMatchObject({
      state: "booked",
      booked: 4,
      toBook: 0,
      line: "4 weeks in the Leave year: booked",
    });
  });

  it("is met or unmet once the Leave year has ended, however much was booked", () => {
    const today = "2026-09-01";
    const threeWeeks = piece("2026-07-06", "2026-07-24");

    expect(line([threeWeeks], { today })).toBe(
      "4 weeks in the Leave year: unmet",
    );
    expect(
      line([threeWeeks, piece("2026-02-02", "2026-02-06")], { today }),
    ).toBe("4 weeks in the Leave year: met");
    // On its last day, it's still not yet booked.
    expect(line([threeWeeks], { today: "2026-08-31" })).toBe(
      "4 weeks in the Leave year: 3 weeks booked, 1 still to book",
    );
  });

  it("counts no Holiday, weekend or day outside the Leave year", () => {
    // Ascension Day is Thursday 14 May: 4 of that week's days.
    expect(line([piece("2026-05-09", "2026-05-17")])).toBe(
      "4 weeks in the Leave year: 0.8 weeks booked, 3.2 still to book",
    );
    // Monday 24 August to Friday 4 September 2026: 6 days in this one.
    const across = [piece("2026-08-24", "2026-09-04")];
    expect(line(across)).toBe(
      "4 weeks in the Leave year: 1.2 weeks booked, 2.8 still to book",
    );
    expect(
      line(across, { bounds: { start: "2026-09-01", end: "2027-08-31" } }),
    ).toBe("4 weeks in the Leave year: 0.8 weeks booked, 3.2 still to book");
  });

  it("in weeks counts each day by the Working pattern in force that day", () => {
    // 2 weeks at five days a week, then 2 at three: 10 days and 6.
    const february = piece("2026-02-02", "2026-02-13");
    const inJune = piece("2026-06-01", "2026-06-10");

    expect(line([february, inJune], { calendar: threeDaysFromJune })).toBe(
      "4 weeks in the Leave year: booked",
    );
    // A day less: a third of a week, never rounded up to look booked.
    expect(
      line([february, piece("2026-06-01", "2026-06-09")], {
        calendar: threeDaysFromJune,
      }),
    ).toBe("4 weeks in the Leave year: 3.66 weeks booked, 0.34 still to book");
  });

  it("in days counts Working days, a Half day half, whatever the pattern", () => {
    const rules = [
      { ...fourWeeks, length: { amount: 5, unit: "days" as const } },
    ];

    expect(
      line(
        [
          piece("2026-02-02", "2026-02-02", { endsMorning: true }),
          piece("2026-06-01", "2026-06-03"),
        ],
        { rules, calendar: threeDaysFromJune },
      ),
    ).toBe("5 days in the Leave year: 3.5 days booked, 1.5 still to book");
  });

  it("is cut down to the part of the Leave year employed, as a Block's length is, saying why", () => {
    // From 1 March 2026: 184 of 365 days, so 20 days come to 10.08.
    expect(
      total([piece("2026-07-06", "2026-07-10")], {
        employed: { startDate: "2026-03-01", leavingDate: null },
      }),
    ).toEqual({
      rule: fourWeeks,
      state: "notYetBooked",
      length: { amount: 2, unit: "weeks" },
      cutDownFrom: { amount: 4, unit: "weeks" },
      madeUp:
        "The Start date, 1 Mar 2026, leaves 184 of the Leave year’s 365 days, so 4 weeks in the Leave year is cut down to 2 weeks in the Leave year, rounded down to the nearest half day.",
      booked: 1,
      toBook: 1,
      line: "2 weeks in the Leave year: 1 week booked, 1 still to book",
    });

    // To 30 November 2025: 91 of 365 days, 4.98, so 4.5, of five a week.
    expect(
      line([], { employed: { ...allYear, leavingDate: "2025-11-30" } }),
    ).toBe("0.9 weeks in the Leave year: not yet booked");
    // Nothing earned until 1 March, as if from a Start date then.
    expect(
      total([], {
        employed: {
          startDate: "2025-09-01",
          leavingDate: null,
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "nothingUntilEnd",
          },
        },
      }),
    ).toMatchObject({
      length: { amount: 2, unit: "weeks" },
      madeUp: expect.stringMatching(/^The day after the Waiting period, /),
    });
    // A Leave year cut down from the twelve months to 31 August.
    expect(
      line([], {
        bounds: { start: "2026-03-01", end: "2026-08-31" },
        cutFrom: danish2025,
      }),
    ).toBe("2 weeks in the Leave year: not yet booked");
  });

  describe("cut down from weeks, in weeks still, each day by the Working pattern in force that day", () => {
    // From 1 March 2026: 10 days of the 20 five days a week come to, so 2
    // weeks.
    const fromMarch = { startDate: "2026-03-01", leavingDate: null };

    it("for one who goes from five days a week to three", () => {
      const from = { calendar: threeDaysFromJune, employed: fromMarch };

      expect(line([piece("2026-06-01", "2026-06-10")], from)).toBe(
        "2 weeks in the Leave year: booked",
      );
      expect(line([piece("2026-06-01", "2026-06-03")], from)).toBe(
        "2 weeks in the Leave year: 1 week booked, 1 still to book",
      );
    });

    it("for one who goes from three days a week to five", () => {
      const threeThenFive: WorkingCalendar = {
        ...calendar,
        patterns: [
          {
            id: "three",
            from: "2026-01-01",
            weeks: 1,
            minutes: [450, 450, 450, 0, 0, 0, 0],
          },
          {
            id: "five",
            from: "2026-09-01",
            weeks: 1,
            minutes: [450, 450, 450, 450, 450, 0, 0],
          },
        ],
      };
      // From 1 July 2026: 184 of 365 days, so 12 days come to 6, 2 weeks at
      // three days a week.
      const from = {
        calendar: threeThenFive,
        bounds: { start: "2026-01-01", end: "2026-12-31" },
        employed: { startDate: "2026-07-01", leavingDate: null },
        today: "2026-07-01",
      };
      const inOctober = piece("2026-10-05", "2026-10-09");

      expect(total([inOctober], from)).toMatchObject({
        madeUp: expect.stringContaining(
          "so 4 weeks in the Leave year is cut down to 2 weeks in the Leave year, rounded down to the nearest half day.",
        ),
        line: "2 weeks in the Leave year: 1 week booked, 1 still to book",
      });
      // The last 5 days of the year would do, not the last 3.
      expect(
        lastFitOf({
          dayCount: undefined,
          ...from,
          total: total([inOctober], from)!,
          standing: [inOctober],
        }),
      ).toBe("2026-12-25");
      expect(line([inOctober, piece("2026-07-06", "2026-07-08")], from)).toBe(
        "2 weeks in the Leave year: booked",
      );
    });

    it("for one whose pattern doesn't change", () => {
      const threeDays: WorkingCalendar = {
        ...calendar,
        workingWeek: [1, 2, 3],
      };
      // 184 of 365 days of 12: 6.04, so 6, 2 weeks at three days a week.
      const from = { calendar: threeDays, employed: fromMarch };

      expect(line([piece("2026-07-06", "2026-07-07")], from)).toBe(
        "2 weeks in the Leave year: 0.66 weeks booked, 1.34 still to book",
      );
      expect(line([piece("2026-07-06", "2026-07-14")], from)).toBe(
        "2 weeks in the Leave year: 1.66 weeks booked, 0.34 still to book",
      );
    });

    it("to two decimal places that add up", () => {
      // Nine worked days in two weeks: a day is 0.2222 weeks. To 31 October
      // 2025: 61 of 365 days, 18 days cut to 3.008, so 3, 0.6667 weeks.
      const nineInTwoWeeks: WorkingCalendar = {
        ...calendar,
        patterns: [
          {
            id: "nine",
            from: "2025-01-06",
            weeks: 2,
            minutes: [
              450, 450, 450, 450, 450, 0, 0, 450, 450, 450, 450, 0, 0, 0,
            ],
          },
        ],
      };
      const from = {
        calendar: nineInTwoWeeks,
        employed: { ...allYear, leavingDate: "2025-10-31" },
      };

      expect(line([], from)).toBe(
        "0.67 weeks in the Leave year: not yet booked",
      );
      expect(line([piece("2025-10-06", "2025-10-07")], from)).toBe(
        "0.67 weeks in the Leave year: 0.44 weeks booked, 0.23 still to book",
      );
    });
  });

  it("never says none is still to book of one not all booked", () => {
    expect(
      shownProgressOf({
        length: { amount: 4 / 3, unit: "weeks" },
        booked: 1.332,
      }),
    ).toEqual({
      booked: { amount: 1.32, unit: "weeks" },
      toBook: { amount: 0.01, unit: "weeks" },
    });
  });

  it("set in days is still cut down in days", () => {
    // From 1 March 2026: 184 of 365 days, 10 days cut to 5.04.
    expect(
      line([piece("2026-06-01", "2026-06-03")], {
        rules: [{ ...fourWeeks, length: { amount: 10, unit: "days" } }],
        calendar: threeDaysFromJune,
        employed: { startDate: "2026-03-01", leavingDate: null },
      }),
    ).toBe("5 days in the Leave year: 3 days booked, 2 still to book");
  });

  it("doesn't apply where the part of the Leave year employed can't hold it", () => {
    // From 17 August: 15 days, 20 cut to 0.82, so 0.5, but a Closure
    // covers all their Working days.
    const closures: Record<string, string | null> = {};
    for (let day = 17; day <= 31; day++) closures[`2026-08-${day}`] = null;
    const employed = { startDate: "2026-08-17", leavingDate: null };

    expect(line([], { employed })).toBe(
      "0.1 weeks in the Leave year: not yet booked",
    );
    expect(
      total([], { employed, calendar: { ...calendar, closures } }),
    ).toBeUndefined();
    // 2 days: cut down to nothing.
    expect(
      total([], { employed: { startDate: "2026-08-30", leavingDate: null } }),
    ).toBeUndefined();
    // Left before it, or no total at all.
    expect(
      total([], { employed: { ...allYear, leavingDate: "2025-08-31" } }),
    ).toBeUndefined();
    expect(total([], { rules: [danishSummer] })).toBeUndefined();
  });
});

describe("a total beside a Requirement of a Block", () => {
  // Monday 6 to Friday 24 July 2026.
  const summer = piece("2026-07-06", "2026-07-24");
  const judging = {
    rules: [danishSummer, fourWeeks],
    pieces: [summer],
    calendar,
    employed: allYear,
  };

  it("takes the same days, each in the rules' order", () => {
    expect(
      requirementsOf({
        dayCount: undefined,
        ...judging,
        bounds: danish2025,
        today: "2026-06-01",
      }).map(({ line }) => line),
    ).toEqual([
      "3 weeks in one go between 1 May and 30 Sep: booked, 6–24 Jul",
      "4 weeks in the Leave year: 3 weeks booked, 1 still to book",
    ]);
  });

  it("shows on its own Leave year's card alone, though a Season runs on", () => {
    expect(
      cardRequirementsOf({
        dayCount: undefined,
        ...judging,
        leaveYears: yearsFrom({ day: 1, month: 9 }),
        leaveYear: {
          year: 2026,
          bounds: { start: "2026-09-01", end: "2027-08-31" },
        },
        today: "2026-09-15",
      }).map(({ line }) => line),
    ).toEqual([
      "3 weeks in one go, 1 May–30 Sep 2026: booked, 6–24 Jul",
      "3 weeks in one go, 1 May–30 Sep 2027: not yet booked",
      "4 weeks in the Leave year: not yet booked",
    ]);
  });

  it("leaves the notice tied to the Block finding its Block", () => {
    const given = {
      ...summer,
      given: [
        {
          firstDay: summer.firstDay,
          lastDay: summer.lastDay,
          givenOn: "2026-05-01",
        },
      ],
    };

    expect(
      brokenLimitsOf({
        dayCount: undefined,
        rules: [fourWeeks, danishSummer, summerNotice],
        pieces: [given],
        calendar,
        requirements: {
          leaveYears: yearsFrom({ day: 1, month: 9 }),
          employed: allYear,
          today: "2026-05-01",
        },
      }).map(({ rule }) => rule),
    ).toEqual([summerNotice]);
  });

  it("is due its reminder by what's missing of it, the Block by its own last start", () => {
    // 1 week of it is still missing: from Tuesday 25 August, so due from
    // Tuesday 28 July. Nothing is due for the Block, which is booked.
    const due = (today: string, standing = [{ ...summer, typeId: "annual" }]) =>
      requirementRemindersDue({
        ...judging,
        standing,
        leaveYears: yearsFrom({ day: 1, month: 9 }),
        today,
      });

    expect(due("2026-07-27")).toEqual([]);
    expect(due("2026-07-28")).toMatchObject([
      {
        requirement: { rule: fourWeeks, toBook: 1 },
        lastDayToStart: "2026-08-25",
      },
    ]);
    expect(due("2026-08-25")).toHaveLength(1);
    expect(due("2026-08-26")).toEqual([]);

    // Other Time off to the year's end from 10 August: from 3 August, so
    // already due on 6 July.
    const parental = {
      ...piece("2026-08-10", "2026-12-31"),
      typeId: "parental",
    };
    expect(due("2026-07-06", [parental])).toMatchObject([
      { lastDayToStart: "2026-08-03" },
    ]);
  });
});

describe("a list of rules with a total", () => {
  it("takes one beside any Requirements of a Block, never two", () => {
    expect(rulesProblem([danishSummer, fourWeeks])).toBeUndefined();
    expect(
      rulesProblem([fourWeeks, { ...fourWeeks, id: "another-total" }]),
    ).toBe("duplicate");
    expect(rulesProblem([{ ...fourWeeks, id: "" }])).toBe("requirement");
    expect(
      rulesProblem([{ ...fourWeeks, length: { amount: 1.5, unit: "weeks" } }]),
    ).toBe("length");
  });

  it("refuses notice tied to one, rather than dropping it", () => {
    const tied = [fourWeeks, { ...summerNotice, tiedTo: fourWeeks.id }];

    expect(withoutOrphanedNotice(tied)).toEqual(tied);
    expect(rulesProblem(tied)).toBe("tie");
  });

  it("isn't compared with the most in one Block", () => {
    expect(
      contradictionsOf(
        [
          fourWeeks,
          { kind: "mostInOneBlock", length: { amount: 2, unit: "weeks" } },
        ],
        undefined,
      ),
    ).toEqual([]);
  });

  it("notes one more than the Allowance, the lowest where there are Steps", () => {
    const over = (allowance: number, over = {}) =>
      totalOverAllowanceOf([danishSummer, fourWeeks], {
        allowance,
        unit: "days",
        standardDay: 480,
        fullTimeWeek: null,
        ...over,
      });

    expect(over(20)).toEqual([]);
    expect(over(19.5)).toEqual([
      "4 weeks in the Leave year is more than the Allowance, 19.5 days.",
    ]);
    const steps = {
      countFrom: "reachedIn" as const,
      list: [
        { months: 12, allowance: 15 },
        { months: 24, allowance: 25 },
      ],
    };
    expect(over(25, { steps })).toEqual([
      "4 weeks in the Leave year is more than the lowest Allowance, 15 days.",
    ]);
    // A week is the Full-time week's, where the Policy sets one.
    expect(over(16, { fullTimeWeek: { days: 4, minutes: 1920 } })).toEqual([]);
    // In hours, 4 weeks of five Standard days are 160.
    expect(over(160 * 60, { unit: "hours" })).toEqual([]);
    expect(over(150 * 60, { unit: "hours" })).toEqual([
      "4 weeks in the Leave year is more than the Allowance, 150h.",
    ]);
    expect(
      totalOverAllowanceOf([danishSummer], {
        allowance: 5,
        unit: "days",
        standardDay: 480,
        fullTimeWeek: null,
      }),
    ).toEqual([]);
  });
});

describe("what new Time off or a change does to a total", () => {
  type Pieces = ReturnType<typeof piece>[];
  const changes = (
    pieces: Pieces,
    change: { removing?: string; adding?: ReturnType<typeof piece> },
    over: Partial<Parameters<typeof requirementChangesOf>[0]> = {},
  ) =>
    requirementChangesOf({
      dayCount: undefined,
      rules: [danishSummer, fourWeeks],
      pieces,
      calendar,
      leaveYears: yearsFrom({ day: 1, month: 1 }),
      employed: allYear,
      today: "2026-01-12",
      ...change,
      ...over,
    });
  const nothing = { meets: [], unbooks: [] };
  // Three weeks in February, in two pieces, outside the summer.
  const february = [
    piece("2026-02-02", "2026-02-13"),
    piece("2026-02-16", "2026-02-20"),
  ];

  it("meets it with the days already booked, in a neutral line", () => {
    expect(
      changes(february, { adding: piece("2026-03-02", "2026-03-06") }),
    ).toEqual({ meets: ["Meets 4 weeks in the Leave year."], unbooks: [] });
  });

  it("says nothing where it adds without meeting it, or it's booked already", () => {
    expect(
      changes(february, {
        adding: piece("2026-03-02", "2026-03-06", { endsMorning: true }),
      }),
    ).toEqual(nothing);
    expect(
      changes([...february, piece("2026-03-02", "2026-03-06")], {
        adding: piece("2026-04-13", "2026-04-17"),
      }),
    ).toEqual(nothing);
  });

  it("meets a Block and a total with one booking, saying both", () => {
    expect(changes([], { adding: piece("2026-06-01", "2026-06-26") })).toEqual({
      meets: [
        "Meets 3 weeks in one go between 1 May and 30 Sep.",
        "Meets 4 weeks in the Leave year.",
      ],
      unbooks: [],
    });
  });

  it("warns when cancelling or cutting short puts it back to not yet booked, not while enough is left", () => {
    const march = piece("2026-03-02", "2026-03-06");
    const booked = [...february, march];
    const unbooked = {
      meets: [],
      unbooks: ["4 weeks in the Leave year goes back to not yet booked."],
    };

    expect(changes(booked, { removing: march.id })).toEqual(unbooked);
    expect(
      changes(booked, {
        removing: march.id,
        adding: piece("2026-03-02", "2026-03-05"),
      }),
    ).toEqual(unbooked);
    // Moved, or with a week to spare.
    expect(
      changes(booked, {
        removing: march.id,
        adding: piece("2026-03-09", "2026-03-13"),
      }),
    ).toEqual(nothing);
    expect(
      changes([...booked, piece("2026-04-13", "2026-04-17")], {
        removing: march.id,
      }),
    ).toEqual(nothing);
  });

  it("is judged across a Leave year's end in each year by its own days, naming the year", () => {
    // Two weeks of December 2026 and two of January 2027.
    const across = piece("2026-12-21", "2027-01-15");
    const december = piece("2026-11-02", "2026-11-13");
    const january = piece("2027-02-01", "2027-02-12");
    // 21–31 December is 9 days, 1–15 January 11: the 4 weeks of 2026 need
    // another day, those of 2027 don't.
    const monday = piece("2026-11-16", "2026-11-16");

    expect(changes([], { adding: across })).toEqual(nothing);
    expect(changes([december, january], { adding: across }).meets).toEqual([
      "Meets 4 weeks in the Leave year to 31 Dec 2027.",
    ]);
    expect(
      changes([december, monday, january], { adding: across }).meets,
    ).toEqual([
      "Meets 4 weeks in the Leave year to 31 Dec 2026.",
      "Meets 4 weeks in the Leave year to 31 Dec 2027.",
    ]);
    expect(
      changes([december, monday, january, across], { removing: across.id })
        .unbooks,
    ).toEqual([
      "4 weeks in the Leave year to 31 Dec 2026 goes back to not yet booked.",
      "4 weeks in the Leave year to 31 Dec 2027 goes back to not yet booked.",
    ]);
  });

  it("is judged in a Leave year the Time off covers whole too", () => {
    expect(
      changes([], { adding: piece("2026-12-28", "2028-01-07") }).meets,
    ).toContain("Meets 4 weeks in the Leave year to 31 Dec 2027.");
  });

  it("names both years where a change moves it from one to the other", () => {
    const booked = piece("2026-10-05", "2026-10-30");

    expect(
      changes([booked], {
        removing: booked.id,
        adding: piece("2027-10-04", "2027-10-29"),
      }),
    ).toEqual({
      meets: ["Meets 4 weeks in the Leave year to 31 Dec 2027."],
      unbooks: [
        "4 weeks in the Leave year to 31 Dec 2026 goes back to not yet booked.",
      ],
    });
  });

  it("says its length cut down to the part of the year employed", () => {
    // From 1 July 2026: 184 of 365 days, 10 of 20.
    expect(
      changes(
        [],
        { adding: piece("2026-10-05", "2026-10-16") },
        { employed: { startDate: "2026-07-01", leavingDate: null } },
      ).meets,
    ).toEqual(["Meets 2 weeks in the Leave year."]);
  });
});
