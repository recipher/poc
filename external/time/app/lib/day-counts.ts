/**
 * A Type's Day count (ADR 0119): which days leave counted in calendar days
 * counts, from its first to its last. What it is, how it's worded and
 * stored, and which days it leaves out of a Worker's calendar. Pure and
 * client-safe.
 */
import { type IsoWeekday, isoWeekdayNames } from "@poc/ui/lib/working-weeks";

import { addDays, isoWeekdayOf } from "./days.ts";
import { countsEveryDay, type Unit } from "./unit-facts.ts";
import { dayOf, holidayOn, type WorkingCalendar } from "./working-days.ts";

/** Which days count: every one, or every one but those it leaves out. */
export type DayCount =
  | { days: "every" }
  | { days: "exceptHolidays" }
  | { days: "exceptHolidaysAndRestDay"; restDay: IsoWeekday };

/** The Day counts there are, as a form offers them. */
export const dayCountChoices = [
  "every",
  "exceptHolidays",
  "exceptHolidaysAndRestDay",
] as const satisfies readonly DayCount["days"][];

/** The Day count of a Type that says none. */
export const everyDayCounts = { days: "every" } as const satisfies DayCount;

/** The weekly rest day unless a Policy names another: Sunday. */
export const usualRestDay: IsoWeekday = 7;

/**
 * What Time off counts in: its Unit and, in calendar days, its Day count,
 * every day where missing. In any other Unit a Day count means nothing. A
 * way of counting with a Unit and a Day count of its own is one.
 */
export interface CountedIn {
  unit: Unit;
  dayCount?: DayCount | undefined;
}

/**
 * What Time off counts in, or what each day of it does, by its date: Time off
 * that starts in a closed Leave year may go on into one that counts otherwise.
 */
export type CountedInByDate = CountedIn | ((date: string) => CountedIn);

/** What `date` counts in, by `counts`. */
export const dateCountedIn = (
  counts: CountedInByDate,
  date: string,
): CountedIn => (typeof counts === "function" ? counts(date) : counts);

/** What Time off counts in from a date on, until the next such run starts. */
export interface CountedInRun extends CountedIn {
  from: string;
}

/**
 * What each date counts in: by `runs`, by date, the first from the beginning,
 * or without them, `always`.
 */
export const runsCountedIn = (
  runs: readonly CountedInRun[] | undefined,
  always: CountedIn,
): CountedInByDate =>
  runs
    ? (date) => runs.filter(({ from }) => from <= date).at(-1) ?? always
    : always;

/** The Day count `counts` goes by: none but in calendar days. */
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

/**
 * Whether Time off counts the same days in `one` as in `other`: both in
 * calendar days by the same Day count, both in weeks, or both in Working
 * days, whatever their Unit.
 */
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

/**
 * What `dayCount` leaves `date` out for in `calendar`: a Holiday of the
 * Worker's, by name, whatever else the day is, even one their Legal Entity
 * works or that floats; or the rest day. Nothing where it counts.
 */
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

/**
 * Whether Time off on `date` costs a day in `calendar`: one `dayCount`
 * counts, or for a Type with none, not in calendar days, a Working day.
 */
export const isCharged = (
  calendar: WorkingCalendar,
  date: string,
  dayCount: DayCount | undefined,
) =>
  dayCount
    ? leftOut(dayCount, calendar, date) === undefined
    : dayOf(calendar, date).kind === "working";

/** The days from `from` to `to`, both included, that `isCharged`, in order. */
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

/** The days `dayCount` counts in a week with no Holiday: seven, or six without the rest day. */
export const daysCountedAWeek = (dayCount: DayCount) =>
  dayCount.days === "exceptHolidaysAndRestDay" ? 6 : 7;

/** `restDay` by name: "Sunday". */
export const restDayName = (restDay: IsoWeekday) => isoWeekdayNames[restDay];

/** Which days `dayCount` leaves out: "Holidays and Sundays", nothing where every day counts. */
export const daysNotCountedText = (dayCount: DayCount) =>
  dayCount.days === "every"
    ? undefined
    : dayCount.days === "exceptHolidays"
      ? "Holidays"
      : `Holidays and ${restDayName(dayCount.restDay)}s`;

/** Which days `dayCount` counts: "every day except Holidays and Sundays". */
export const dayCountText = (dayCount: DayCount) => {
  const notCounted = daysNotCountedText(dayCount);
  return notCounted === undefined
    ? "every day"
    : `every day except ${notCounted}`;
};

/** The two columns a Day count is stored in, null where every day counts. */
export interface DayCountColumns {
  dayCount: StoredDayCount | null;
  restDay: IsoWeekday | null;
}

/** The Day count an amount in `unit` was made by, as a field, from its `columns`. */
export const madeByDayCount = (
  unit: Unit,
  columns: DayCountColumns,
): { dayCount?: DayCount } =>
  unit === "calendarDays" ? dayCountField(dayCountFrom(columns)) : {};

/** What a `day_count` column says: what's left out, as every day is null. */
export type StoredDayCount = Exclude<DayCount["days"], "every">;

/** The columns that hold `dayCount`. */
export const dayCountColumns = (
  dayCount: DayCount | undefined,
): DayCountColumns =>
  dayCount === undefined || dayCount.days === "every"
    ? { dayCount: null, restDay: null }
    : {
        dayCount: dayCount.days,
        restDay: "restDay" in dayCount ? dayCount.restDay : null,
      };

/** The Day count `columns` hold, nothing where every day counts. */
export const dayCountFrom = ({
  dayCount,
  restDay,
}: DayCountColumns): DayCount | undefined =>
  dayCount === null
    ? undefined
    : dayCount === "exceptHolidays"
      ? { days: dayCount }
      : { days: dayCount, restDay: restDay ?? usualRestDay };

/** What a row counts in, by the `unit` and Day count its columns hold. */
export const columnsCountedIn = <U extends Unit>({
  unit,
  ...columns
}: { unit: U } & DayCountColumns): { unit: U; dayCount?: DayCount } => ({
  unit,
  ...dayCountField(dayCountOf({ unit, dayCount: dayCountFrom(columns) })),
});
