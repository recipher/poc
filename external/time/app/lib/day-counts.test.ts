// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  countsAlike,
  type DayCount,
  dayCountColumns,
  dayCountFrom,
  dayCountText,
} from "./day-counts.ts";
import {
  correctedDays,
  countOpenAbsence,
  countTimeOffIn,
  passedOverText,
} from "./time-off.ts";
import { workingCalendarOf, type WorkingCalendar } from "./working-days.ts";

// Which days a Type in calendar days counts (ADR 0119), in August 2027: the
// 13th is a Friday, the 16th a Monday.

const every: DayCount = { days: "every" };
const exceptHolidays: DayCount = { days: "exceptHolidays" };
const exceptSundays: DayCount = {
  days: "exceptHolidaysAndRestDay",
  restDay: 7,
};
const all = [every, exceptHolidays, exceptSundays];

/** A Worker's calendar in Uruguay, its Holidays on `dates`. */
const calendarWith = (
  dates: Record<string, readonly string[]> = {},
  {
    worked = [],
    ...rest
  }: Partial<Parameters<typeof workingCalendarOf>[0]> & {
    worked?: readonly string[];
  } = {},
) =>
  workingCalendarOf({
    worker: { country: "UY", region: "UY-MO" },
    legalEntity: { country: "UY", closures: [], workedHolidays: worked },
    workingWeek: [1, 2, 3, 4, 5],
    holidaysFloat: false,
    countryYears: [
      {
        country: "UY",
        year: 2027,
        holidays: Object.entries(dates).map(([date, regions]) => ({
          name: `Holiday ${date.slice(8)}`,
          date,
          regions: [...regions],
        })),
      },
    ],
    ...rest,
  });

const span = (firstDay: string, lastDay: string) => ({
  firstDay,
  lastDay,
  startsAfternoon: false,
  endsMorning: false,
});
const counted = (
  dayCount: DayCount | undefined,
  calendar: WorkingCalendar,
  firstDay: string,
  lastDay: string,
) =>
  countTimeOffIn(
    { unit: "calendarDays", ...(dayCount && { dayCount }) },
    calendar,
    span(firstDay, lastDay),
  );
const costs = (calendar: WorkingCalendar, firstDay: string, lastDay: string) =>
  all.map((dayCount) => counted(dayCount, calendar, firstDay, lastDay).total);

describe("counting calendar days by a Day count", () => {
  it("costs 5 from Monday to Friday whichever it is, and 4, 4 and 3 from Friday to Monday", () => {
    const calendar = calendarWith();

    expect(costs(calendar, "2027-08-09", "2027-08-13")).toEqual([5, 5, 5]);
    expect(costs(calendar, "2027-08-13", "2027-08-16")).toEqual([4, 4, 3]);
  });

  it("counts every day where none is said", () => {
    const calendar = calendarWith({ "2027-08-16": [] });

    expect(counted(undefined, calendar, "2027-08-13", "2027-08-16").total).toBe(
      4,
    );
  });

  it("charges nothing for a Holiday inside, Working day or not, and once where it's the rest day", () => {
    const monday = calendarWith({ "2027-08-16": [] });
    const saturday = calendarWith({ "2027-08-14": [] });
    const sunday = calendarWith({ "2027-08-15": [] });

    expect(costs(monday, "2027-08-13", "2027-08-16")).toEqual([4, 3, 2]);
    expect(costs(saturday, "2027-08-13", "2027-08-16")).toEqual([4, 3, 2]);
    expect(costs(sunday, "2027-08-13", "2027-08-16")).toEqual([4, 3, 3]);
  });

  it("leaves out the Holidays of the Worker's Country and Region alone", () => {
    const theirs = calendarWith({ "2027-08-16": ["UY-MO"] });
    const another = calendarWith({ "2027-08-16": ["UY-SA"] });
    const elsewhere = calendarWith(
      { "2027-08-16": [] },
      { worker: { country: "BR", region: null } },
    );

    expect(costs(theirs, "2027-08-13", "2027-08-16")).toEqual([4, 3, 2]);
    expect(costs(another, "2027-08-13", "2027-08-16")).toEqual([4, 4, 3]);
    expect(costs(elsewhere, "2027-08-13", "2027-08-16")).toEqual([4, 4, 3]);
  });

  it("leaves out a Holiday the Legal Entity works, and a Floating one, which cost a Working day", () => {
    const holiday = { "2027-08-16": [] };
    const worked = calendarWith(holiday, { worked: ["2027-08-16"] });
    const floating = calendarWith(holiday, { holidaysFloat: true });

    for (const calendar of [worked, floating]) {
      expect(costs(calendar, "2027-08-13", "2027-08-16")).toEqual([4, 3, 2]);
      expect(
        countTimeOffIn(
          { unit: "days" },
          calendar,
          span("2027-08-13", "2027-08-16"),
        ).total,
      ).toBe(2);
    }
  });

  it("charges for a Closure, and leaves out a Holiday it falls on", () => {
    const shut = (date: string) =>
      calendarWith(
        { "2027-08-16": [] },
        {
          legalEntity: {
            country: "UY",
            closures: [{ date, name: "Shutdown" }],
            workedHolidays: [],
          },
        },
      );

    expect(costs(shut("2027-08-13"), "2027-08-13", "2027-08-16")).toEqual([
      4, 3, 2,
    ]);
    expect(costs(shut("2027-08-16"), "2027-08-13", "2027-08-16")).toEqual([
      4, 3, 2,
    ]);
  });

  it("leaves out the weekday the Policy names", () => {
    const fridays: DayCount = { days: "exceptHolidaysAndRestDay", restDay: 5 };

    const { days } = counted(
      fridays,
      calendarWith(),
      "2027-08-13",
      "2027-08-16",
    );

    expect(days.map(({ date }) => date)).toEqual([
      "2027-08-14",
      "2027-08-15",
      "2027-08-16",
    ]);
  });

  it("says which days inside don't count", () => {
    const calendar = calendarWith({ "2027-08-16": [] });
    const said = (dayCount: DayCount) =>
      passedOverText(
        counted(dayCount, calendar, "2027-08-08", "2027-08-16").passedOver,
      );

    expect(said(every)).toBeUndefined();
    expect(said(exceptHolidays)).toBe("Holiday 16 (Holiday)");
    expect(said(exceptSundays)).toBe("2 Sundays, Holiday 16 (Holiday)");
    expect(
      passedOverText(
        counted(exceptSundays, calendar, "2027-08-14", "2027-08-15").passedOver,
      ),
    ).toBe("1 Sunday");
  });

  it("counts Open Absence and changed dates the same way", () => {
    const calendar = calendarWith({ "2027-08-16": [] });
    const counts = { unit: "calendarDays", dayCount: exceptSundays } as const;

    expect(
      countOpenAbsence(
        calendar,
        { firstDay: "2027-08-12", startsAfternoon: false },
        "2027-08-17",
        [span("2027-08-13", "2027-08-13")],
        counts,
      ).days.map(({ date }) => date),
    ).toEqual(["2027-08-12", "2027-08-14", "2027-08-17"]);
    expect(
      correctedDays(
        span("2027-08-13", "2027-08-13"),
        [{ date: "2027-08-13", amount: 1, minutes: 480 }],
        span("2027-08-13", "2027-08-17"),
        calendar,
        counts,
      ).total,
    ).toBe(3);
  });
});

describe("a Day count", () => {
  it("is said in words, its rest day by name", () => {
    expect(all.map(dayCountText)).toEqual([
      "every day",
      "every day except Holidays",
      "every day except Holidays and Sundays",
    ]);
  });

  it("comes back from its columns, every day storing nothing", () => {
    expect(
      all.map((dayCount) => dayCountFrom(dayCountColumns(dayCount))),
    ).toEqual([undefined, exceptHolidays, exceptSundays]);
    expect(dayCountColumns(undefined)).toEqual({
      dayCount: null,
      restDay: null,
    });
  });

  it("is told apart only in calendar days", () => {
    const inCalendarDays = (dayCount?: DayCount) =>
      ({ unit: "calendarDays", ...(dayCount && { dayCount }) }) as const;

    expect(countsAlike(inCalendarDays(), inCalendarDays(every))).toBe(true);
    expect(countsAlike(inCalendarDays(), inCalendarDays(exceptHolidays))).toBe(
      false,
    );
    expect(
      countsAlike(
        inCalendarDays(exceptSundays),
        inCalendarDays({ ...exceptSundays, restDay: 5 }),
      ),
    ).toBe(false);
    expect(countsAlike(inCalendarDays(), { unit: "days" })).toBe(false);
    expect(countsAlike({ unit: "hours" }, { unit: "days" })).toBe(true);
  });
});
