import { type IsoWeekday, isoWeekdayNames } from "@poc/ui/lib/working-weeks";

import { addDays, isoWeekdayOf } from "./days.ts";
import { countsEveryDay, type Unit } from "./unit-facts.ts";
import { dayOf, holidayOn, type WorkingCalendar } from "./working-days.ts";

export type DayCount =
  | { days: "every" }
  | { days: "exceptHolidays" }
  | { days: "exceptHolidaysAndRestDay"; restDay: IsoWeekday };

export const dayCountChoices = [
  "every",
  "exceptHolidays",
  "exceptHolidaysAndRestDay",
] as const satisfies readonly DayCount["days"][];

export const everyDayCounts = { days: "every" } as const satisfies DayCount;

/** The weekly rest day unless a Policy names another: Sunday. */
export const usualRestDay: IsoWeekday = 7;

export interface CountedIn {
  unit: Unit;
  dayCount?: DayCount | undefined;
}

export type CountedInByDate = CountedIn | ((date: string) => CountedIn);

export const dateCountedIn = (
  counts: CountedInByDate,
  date: string,
): CountedIn => (typeof counts === "function" ? counts(date) : counts);

export interface CountedInRun extends CountedIn {
  from: string;
}

export const runsCountedIn = (
  runs: readonly CountedInRun[] | undefined,
  always: CountedIn,
): CountedInByDate =>
  runs
    ? (date) => runs.filter(({ from }) => from <= date).at(-1) ?? always
    : always;

export const dayCountOf = ({
  unit = "days",
  dayCount,
}: {
  unit?: Unit | null | undefined;
  dayCount?: DayCount | undefined;
}): DayCount | undefined =>
  unit === "calendarDays" ? (dayCount ?? everyDayCounts) : undefined;

/**
 * `dayCount` as settings keep it, to be spread into them: every day goes
 * unsaid, so there's one way to say it.
 */
export const dayCountField = (
  dayCount: DayCount | undefined,
): { dayCount?: DayCount } =>
  dayCount === undefined || dayCount.days === "every" ? {} : { dayCount };

export function countsAlike(one: CountedIn, other: CountedIn) {
  const [a, b] = [dayCountOf(one), dayCountOf(other)].map(dayCountColumns);
  return (
    countsEveryDay(one.unit) === countsEveryDay(other.unit) &&
    a!.dayCount === b!.dayCount &&
    a!.restDay === b!.restDay
  );
}

/**
 * Whether an amount in `one` can be told from one in `other` as more or less:
 * the same Unit and, in calendar days, the same Day count, as 28 of every day
 * except Holidays may give more than 30 of every day.
 */
export const comparesWith = (one: CountedIn, other: CountedIn) =>
  one.unit === other.unit && countsAlike(one, other);

export function leftOut(
  dayCount: DayCount,
  calendar: WorkingCalendar,
  date: string,
): { holiday: string } | { restDay: IsoWeekday } | undefined {
  if (dayCount.days === "every") return undefined;
  const holiday = holidayOn(calendar, date);
  if (holiday !== undefined) return { holiday };
  return dayCount.days === "exceptHolidaysAndRestDay" &&
    isoWeekdayOf(date) === dayCount.restDay
    ? { restDay: dayCount.restDay }
    : undefined;
}

export const isCharged = (
  calendar: WorkingCalendar,
  date: string,
  dayCount: DayCount | undefined,
) =>
  dayCount
    ? leftOut(dayCount, calendar, date) === undefined
    : dayOf(calendar, date).kind === "working";

export function chargedDaysBetween(
  calendar: WorkingCalendar,
  from: string,
  to: string,
  dayCount: DayCount | undefined,
): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (isCharged(calendar, day, dayCount)) days.push(day);
  }
  return days;
}

export const daysCountedAWeek = (dayCount: DayCount) =>
  dayCount.days === "exceptHolidaysAndRestDay" ? 6 : 7;

export const restDayName = (restDay: IsoWeekday) => isoWeekdayNames[restDay];

export const daysNotCountedText = (dayCount: DayCount) =>
  dayCount.days === "every"
    ? undefined
    : dayCount.days === "exceptHolidays"
      ? "Holidays"
      : `Holidays and ${restDayName(dayCount.restDay)}s`;

export const dayCountText = (dayCount: DayCount) => {
  const notCounted = daysNotCountedText(dayCount);
  return notCounted === undefined
    ? "every day"
    : `every day except ${notCounted}`;
};

export interface DayCountColumns {
  dayCount: StoredDayCount | null;
  restDay: IsoWeekday | null;
}

export const madeByDayCount = (
  unit: Unit,
  columns: DayCountColumns,
): { dayCount?: DayCount } =>
  unit === "calendarDays" ? dayCountField(dayCountFrom(columns)) : {};

export type StoredDayCount = Exclude<DayCount["days"], "every">;

export const dayCountColumns = (
  dayCount: DayCount | undefined,
): DayCountColumns =>
  dayCount === undefined || dayCount.days === "every"
    ? { dayCount: null, restDay: null }
    : {
        dayCount: dayCount.days,
        restDay: "restDay" in dayCount ? dayCount.restDay : null,
      };

export const dayCountFrom = ({
  dayCount,
  restDay,
}: DayCountColumns): DayCount | undefined =>
  dayCount === null
    ? undefined
    : dayCount === "exceptHolidays"
      ? { days: dayCount }
      : { days: dayCount, restDay: restDay ?? usualRestDay };

export const columnsCountedIn = <U extends Unit>({
  unit,
  ...columns
}: { unit: U } & DayCountColumns): { unit: U; dayCount?: DayCount } => ({
  unit,
  ...dayCountField(dayCountOf({ unit, dayCount: dayCountFrom(columns) })),
});
