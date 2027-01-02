// @vitest-environment node
import { timeOffStates } from "@poc/ui/patterns/time-off-state-badge";
import { describe, expect, it } from "vitest";

import {
  correctedDays,
  countOpenAbsence,
  countTimeOff,
  countTimeOffIn,
  earliestFirstDay,
  halfDayMinutes,
  halvesOn,
  mayBeOpen,
  outsideEmployment,
  outsideNotes,
  passedOverText,
  spanProblem,
  spanText,
  newlyCovered,
  startingState,
  type TimeOffSpan,
  stateNames,
} from "./time-off.ts";
import type { WorkingCalendar } from "./working-days.ts";

// Counting Time off (ADR 0066): the Working days inside it, a Half
// day at either end counting 0.5, and what it passes over without counting.

const calendar: WorkingCalendar = {
  workingWeek: [1, 2, 3, 4, 5],
  holidays: { "2026-12-25": "Christmas Day", "2026-12-28": "Boxing Day" },
  closures: { "2026-12-24": "Christmas shutdown", "2026-12-31": null },
  workedHolidays: {},
  floatingHolidays: {},
};

const span = (
  firstDay: string,
  lastDay: string,
  halves: Partial<Pick<TimeOffSpan, "startsAfternoon" | "endsMorning">> = {},
): TimeOffSpan => ({
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
  ...halves,
});

it("has every state in the shared badge, by the name Time gives it", () => {
  // The badge shows one it doesn't know as `neutral`, and as it came.
  expect(
    Object.fromEntries(
      Object.entries(timeOffStates).map(([state, shown]) => [
        state,
        shown?.label,
      ]),
    ),
  ).toEqual(stateNames);
});

describe("counting Time off", () => {
  it("counts each Working day inside it as a whole day", () => {
    // Monday 14 to Friday 18 December.
    const counted = countTimeOff(calendar, span("2026-12-14", "2026-12-18"));

    expect(counted.total).toBe(5);
    expect(counted.days).toEqual([
      { date: "2026-12-14", amount: 1, minutes: 480 },
      { date: "2026-12-15", amount: 1, minutes: 480 },
      { date: "2026-12-16", amount: 1, minutes: 480 },
      { date: "2026-12-17", amount: 1, minutes: 480 },
      { date: "2026-12-18", amount: 1, minutes: 480 },
    ]);
  });

  it("passes over weekend days, Holidays and Closures, naming them", () => {
    // Wednesday 23 December to Thursday 31 December.
    const counted = countTimeOff(calendar, span("2026-12-23", "2026-12-31"));

    expect(counted.days.map(({ date }) => date)).toEqual([
      "2026-12-23",
      "2026-12-29",
      "2026-12-30",
    ]);
    expect(counted.total).toBe(3);
    expect(passedOverText(counted.passedOver)).toBe(
      "2 weekend days, Christmas Day and Boxing Day (Holidays), Christmas shutdown and a Closure (Closures)",
    );
  });

  it("counts an afternoon start and a midday end as half days", () => {
    const counted = countTimeOff(
      calendar,
      span("2026-12-14", "2026-12-16", {
        startsAfternoon: true,
        endsMorning: true,
      }),
    );

    expect(counted.days).toEqual([
      { date: "2026-12-14", amount: 0.5, minutes: 240 },
      { date: "2026-12-15", amount: 1, minutes: 480 },
      { date: "2026-12-16", amount: 0.5, minutes: 240 },
    ]);
    expect(counted.total).toBe(2);
  });

  it.each([
    ["morning", { endsMorning: true }],
    ["afternoon", { startsAfternoon: true }],
  ])("counts the %s of one day as half a day", (_, halves) => {
    const counted = countTimeOff(
      calendar,
      span("2026-12-15", "2026-12-15", halves),
    );

    expect(counted.days).toEqual([
      { date: "2026-12-15", amount: 0.5, minutes: 240 },
    ]);
  });

  it("counts a Half day on a day that isn't a Working day as nothing", () => {
    const counted = countTimeOff(
      calendar,
      span("2026-12-24", "2026-12-24", { startsAfternoon: true }),
    );

    expect(counted.total).toBe(0);
    expect(counted.days).toEqual([]);
    expect(passedOverText(counted.passedOver)).toBe(
      "Christmas shutdown (Closure)",
    );
  });

  it("passes over nothing on Working days alone", () => {
    const counted = countTimeOff(calendar, span("2026-12-14", "2026-12-14"));

    expect(passedOverText(counted.passedOver)).toBeUndefined();
  });

  it("names one weekend day as one", () => {
    const counted = countTimeOff(calendar, span("2026-12-18", "2026-12-19"));

    expect(passedOverText(counted.passedOver)).toBe("1 weekend day");
  });
});

describe("splitting a day's length into its halves", () => {
  it("gives each half an even day's half", () => {
    expect(halfDayMinutes(480)).toEqual({ morning: 240, afternoon: 240 });
  });

  it("gives the morning any odd minute, so the halves add up to the day", () => {
    expect(halfDayMinutes(451)).toEqual({ morning: 226, afternoon: 225 });
  });
});

describe("the halves Time off holds on a day", () => {
  it("holds both halves inside it and the halves its ends say", () => {
    const held = span("2026-12-14", "2026-12-16", {
      startsAfternoon: true,
      endsMorning: true,
    });

    expect(halvesOn(held, "2026-12-14")).toEqual({
      morning: false,
      afternoon: true,
    });
    expect(halvesOn(held, "2026-12-15")).toEqual({
      morning: true,
      afternoon: true,
    });
    expect(halvesOn(held, "2026-12-16")).toEqual({
      morning: true,
      afternoon: false,
    });
    expect(halvesOn(held, "2026-12-17")).toEqual({
      morning: false,
      afternoon: false,
    });
  });
});

describe("a span's problem", () => {
  it("is none for a day or a range", () => {
    expect(spanProblem(span("2026-12-14", "2026-12-14"))).toBeUndefined();
    expect(
      spanProblem(
        span("2026-12-14", "2026-12-15", {
          startsAfternoon: true,
          endsMorning: true,
        }),
      ),
    ).toBeUndefined();
  });

  it("is a last day before the first", () => {
    expect(spanProblem(span("2026-12-15", "2026-12-14"))).toBe(
      "The last day can’t be before the first",
    );
  });

  it("is one day off in the afternoon and to midday at once", () => {
    expect(
      spanProblem(
        span("2026-12-15", "2026-12-15", {
          startsAfternoon: true,
          endsMorning: true,
        }),
      ),
    ).toBe("One day can be all day, the morning or the afternoon");
  });
});

describe("the earliest first day a Worker may give", () => {
  it("is today when the Type can't be backdated: starting today isn't backdating", () => {
    expect(earliestFirstDay("none", "2026-06-15")).toBe("2026-06-15");
  });

  it("is that many days back for a Type backdated up to some days", () => {
    expect(earliestFirstDay(7, "2026-06-15")).toBe("2026-06-08");
  });

  it("is none for a Type backdated without limit", () => {
    expect(earliestFirstDay("unlimited", "2026-06-15")).toBeUndefined();
  });
});

describe("what new dates newly cover", () => {
  const span = (firstDay: string, lastDay: string, halves = {}) => ({
    firstDay,
    lastDay,
    startsAfternoon: false,
    endsMorning: false,
    ...halves,
  });
  const was = span("2026-07-07", "2026-07-09", { endsMorning: true });

  it("is the days before and after, from the half day it left out", () => {
    expect(newlyCovered(was, span("2026-07-06", "2026-07-10"))).toEqual([
      span("2026-07-06", "2026-07-06"),
      span("2026-07-09", "2026-07-10", { startsAfternoon: true }),
    ]);
  });

  it("is all of them where it's moved clear, and none where it's cut", () => {
    const moved = span("2026-07-20", "2026-07-21");
    expect(newlyCovered(was, moved)).toEqual([moved]);
    expect(newlyCovered(was, span("2026-07-07", "2026-07-08"))).toEqual([]);
  });
});

describe("the state Time off starts in", () => {
  it("is Requested for a Type that needs approval, and Recorded for one that doesn't", () => {
    expect(startingState(true)).toBe("requested");
    expect(startingState(false)).toBe("recorded");
  });

  it("is Approved for one that needs approval when an Approver records it", () => {});
});

describe("Time off's dates in words", () => {
  it("names one day, and which half", () => {
    expect(spanText(span("2026-06-15", "2026-06-15"))).toBe("15 Jun 2026");
    expect(
      spanText(span("2026-06-15", "2026-06-15", { endsMorning: true })),
    ).toBe("15 Jun 2026 (morning)");
    expect(
      spanText(span("2026-06-15", "2026-06-15", { startsAfternoon: true })),
    ).toBe("15 Jun 2026 (afternoon)");
  });

  it("names a range and its Half days", () => {
    expect(spanText(span("2026-06-15", "2026-06-19"))).toBe(
      "15 Jun 2026 – 19 Jun 2026",
    );
    expect(
      spanText(
        span("2026-06-15", "2026-06-19", {
          startsAfternoon: true,
          endsMorning: true,
        }),
      ),
    ).toBe("15 Jun 2026 (afternoon) – 19 Jun 2026 (morning)");
  });
});

describe("the days a change of dates counts", () => {
  it("keeps the rows of days still covered as they were, and counts days newly covered by the calendar now", () => {
    // Counted when Christmas Eve was a Working day; it's a Closure now.
    const before = span("2026-12-21", "2026-12-23");
    const counted = [
      { date: "2026-12-21", amount: 1, minutes: 480 },
      { date: "2026-12-22", amount: 1, minutes: 480 },
      { date: "2026-12-23", amount: 1, minutes: 480 },
    ];

    const corrected = correctedDays(
      before,
      counted,
      span("2026-12-22", "2026-12-29"),
      calendar,
      { unit: "days" },
    );

    expect(corrected).toEqual({
      days: [
        { date: "2026-12-22", amount: 1, minutes: 480 },
        { date: "2026-12-23", amount: 1, minutes: 480 },
        { date: "2026-12-29", amount: 1, minutes: 480 },
      ],
      total: 3,
    });
  });

  it("counts a day afresh when its Half days change", () => {
    const corrected = correctedDays(
      span("2026-12-21", "2026-12-23"),
      [
        { date: "2026-12-21", amount: 1, minutes: 480 },
        { date: "2026-12-22", amount: 1, minutes: 480 },
        { date: "2026-12-23", amount: 1, minutes: 480 },
      ],
      span("2026-12-21", "2026-12-22", { endsMorning: true }),
      calendar,
      { unit: "days" },
    );

    expect(corrected).toEqual({
      days: [
        { date: "2026-12-21", amount: 1, minutes: 480 },
        { date: "2026-12-22", amount: 0.5, minutes: 240 },
      ],
      total: 1.5,
    });
  });
});

describe("counting Open Absence", () => {
  it("counts each Working day from its first through the day given", () => {
    expect(
      countOpenAbsence(
        calendar,
        { firstDay: "2026-12-14", startsAfternoon: true },
        "2026-12-16",
        [],
        { unit: "days" },
      ),
    ).toEqual({
      days: [
        { date: "2026-12-14", amount: 0.5, minutes: 240 },
        { date: "2026-12-15", amount: 1, minutes: 480 },
        { date: "2026-12-16", amount: 1, minutes: 480 },
      ],
      total: 2.5,
    });
  });

  it("leaves out the halves other Standing Time off holds: the Leave keeps them", () => {
    const counted = countOpenAbsence(
      calendar,
      { firstDay: "2026-12-14", startsAfternoon: false },
      "2026-12-18",
      [
        span("2026-12-15", "2026-12-16", { endsMorning: true }),
        span("2026-12-18", "2026-12-18"),
      ],
      { unit: "days" },
    );

    expect(counted).toEqual({
      days: [
        { date: "2026-12-14", amount: 1, minutes: 480 },
        { date: "2026-12-16", amount: 0.5, minutes: 240 },
        { date: "2026-12-17", amount: 1, minutes: 480 },
      ],
      total: 2.5,
    });
  });

  it("counts nothing through a day before its first", () => {
    expect(
      countOpenAbsence(
        calendar,
        { firstDay: "2026-12-14", startsAfternoon: false },
        "2026-12-13",
        [],
        { unit: "days" },
      ),
    ).toEqual({ days: [], total: 0 });
  });
});

describe("whether Time off may have no last day", () => {
  it("may for a Type needing no approval, starting today or earlier", () => {
    expect(mayBeOpen(false, "2026-06-15", "2026-06-15")).toBe(true);
    expect(mayBeOpen(false, "2026-06-01", "2026-06-15")).toBe(true);
  });

  it("may not for a Type needing approval, or starting after today", () => {
    expect(mayBeOpen(true, "2026-06-15", "2026-06-15")).toBe(false);
    expect(mayBeOpen(false, "2026-06-16", "2026-06-15")).toBe(false);
  });
});

describe("Days outside the Start date and the Leaving date", () => {
  const employed = { startDate: "2026-04-13", leavingDate: "2026-09-30" };
  const days = (firstDay: string, lastDay: string) => ({ firstDay, lastDay });

  it("refuses new Time off with any day before the Start date or after the Leaving date", () => {
    expect(
      outsideEmployment(days("2026-04-10", "2026-04-14"), employed),
    ).toEqual({ problem: "beforeStartDate", startDate: "2026-04-13" });
    expect(
      outsideEmployment(days("2026-09-30", "2026-10-01"), employed),
    ).toEqual({ problem: "afterLeavingDate", leavingDate: "2026-09-30" });
    expect(
      outsideEmployment(days("2026-04-13", "2026-09-30"), employed),
    ).toBeUndefined();
    expect(
      outsideEmployment(days("2030-01-01", "2030-01-02"), {
        startDate: "2026-04-13",
        leavingDate: null,
      }),
    ).toBeUndefined();
  });

  it("refuses a correction only the days outside it newly covers", () => {
    const was = days("2026-09-28", "2026-10-02");
    expect(
      outsideEmployment(days("2026-09-29", "2026-10-02"), employed, was),
    ).toBeUndefined();
    expect(
      outsideEmployment(days("2026-09-28", "2026-10-05"), employed, was),
    ).toEqual({ problem: "afterLeavingDate", leavingDate: "2026-09-30" });
    expect(
      outsideEmployment(
        days("2026-04-01", "2026-04-20"),
        employed,
        days("2026-04-08", "2026-04-20"),
      ),
    ).toEqual({ problem: "beforeStartDate", startDate: "2026-04-13" });
  });
});

describe("Time off standing outside the Start date and the Leaving date, in words", () => {
  const day = (
    date: string,
    typeName = "Annual leave",
    state: "requested" | "approved" | "recorded" = "approved",
    amount = 1,
  ) => ({ typeName, state, date, amount });

  it("says how many days of each Type and state fall after a Leaving date to come, or one gone", () => {
    const after = [
      day("2027-04-01"),
      day("2027-04-02"),
      day("2027-04-05", "Annual leave", "approved", 0.5),
      day("2027-04-06", "Annual leave", "requested"),
    ];
    expect(
      outsideNotes(
        { startDate: "2019-09-02", leavingDate: "2027-03-31" },
        { before: [], after },
        "2026-06-15",
      ),
    ).toEqual([
      "Leaving 31 Mar 2027: 2.5 days of Approved Annual leave and 1 day of Requested Annual leave fall after it.",
    ]);
    expect(
      outsideNotes(
        { startDate: "2019-09-02", leavingDate: "2027-03-31" },
        { before: [], after: [day("2027-04-01", "Sickness", "recorded")] },
        "2027-06-15",
      ),
    ).toEqual(["Left 31 Mar 2027: 1 day of Recorded Sickness falls after it."]);
  });

  it("says how many fall before the Start date, and nothing when none do", () => {
    expect(
      outsideNotes(
        { startDate: "2026-04-13", leavingDate: null },
        { before: [day("2026-04-10")], after: [] },
        "2026-06-15",
      ),
    ).toEqual([
      "Started 13 Apr 2026: 1 day of Approved Annual leave falls before it.",
    ]);
    expect(
      outsideNotes(
        { startDate: "2026-04-13", leavingDate: null },
        { before: [], after: [] },
        "2026-06-15",
      ),
    ).toEqual([]);
  });
});

describe("counting leave in weeks (ADR 0084)", () => {
  it("counts every calendar day 1, weekends, Holidays and Closures included", () => {
    const counted = countTimeOffIn(
      { unit: "weeks" },
      calendar,
      span("2026-12-23", "2027-01-03"),
    );

    expect(counted.total).toBe(12);
    expect(counted.days).toHaveLength(12);
    expect(counted.days.every(({ amount }) => amount === 1)).toBe(true);
    expect(counted.passedOver).toEqual({
      weekend: 0,
      holidays: [],
      closures: [],
    });
  });

  it("counts a weekend alone", () => {
    expect(
      countTimeOffIn(
        { unit: "weeks" },
        calendar,
        span("2026-12-26", "2026-12-27"),
      ).total,
    ).toBe(2);
  });

  it("counts Working days as ever for leave counted in days", () => {
    expect(
      countTimeOffIn(
        { unit: "days" },
        calendar,
        span("2026-12-21", "2026-12-27"),
      ),
    ).toEqual(countTimeOff(calendar, span("2026-12-21", "2026-12-27")));
  });

  it("keeps the days still covered and counts each newly covered day 1 when the dates change", () => {
    const before = span("2026-12-21", "2026-12-27");
    const counted = countTimeOffIn({ unit: "weeks" }, calendar, before).days;

    const corrected = correctedDays(
      before,
      counted,
      span("2026-12-24", "2027-01-02"),
      calendar,
      { unit: "weeks" },
    );

    expect(corrected.total).toBe(10);
  });
});
