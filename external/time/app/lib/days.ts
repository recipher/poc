/**
 * ISO `YYYY-MM-DD` dates as whole days, in UTC, with no time zone:
 * Entities' Schedule arithmetic (`app/lib/schedules/days.ts`
 * there), and what Time's pages say of them that `@poc/ui/lib/date`
 * doesn't. Client-safe.
 */
import { formatDate, formatDateRange } from "@poc/ui/lib/date";
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";

export interface DaySpan {
  firstDay: string;
  lastDay: string;
}

export const overlaps = (a: DaySpan, b: DaySpan) =>
  a.firstDay <= b.lastDay && a.lastDay >= b.firstDay;

const msPerDay = 24 * 60 * 60 * 1000;

export const dayNumber = (iso: string) =>
  Math.round(Date.parse(`${iso}T00:00:00Z`) / msPerDay);

/** Days since 1970-01-01 as an ISO date. */
export const isoOf = (day: number) =>
  new Date(day * msPerDay).toISOString().slice(0, 10);

/** `iso` moved by `days`, back for a negative number. */
export const addDays = (iso: string, days: number) =>
  isoOf(dayNumber(iso) + days);

/** `iso`'s ISO weekday, Monday 1 to Sunday 7. */
export const isoWeekdayOf = (iso: string) =>
  (((((dayNumber(iso) + 3) % 7) + 7) % 7) + 1) as IsoWeekday;

/** The year, month (1 to 12) and day of `iso`. */
export const partsOf = (iso: string) => {
  const [year, month, day] = iso.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  return { year, month, day };
};

/**
 * The ISO date of `day` in `month` (1 to 12, 13 the next January) of
 * `year`; day 0 is the last of the month before.
 */
export const isoFrom = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);

/**
 * The same day as `iso`, `months` away, back for a negative number: where
 * that month is shorter, its last day (31 January and 1 month: 28
 * February, or the 29th in a leap year).
 */
export const addMonths = (iso: string, months: number) => {
  const { year, month, day } = partsOf(iso);
  const lastDay = partsOf(isoFrom(year, month + months + 1, 0)).day;
  return isoFrom(year, month + months, Math.min(day, lastDay));
};

/**
 * The last day of `count` weeks, months or years from `iso`, which is the
 * first of them: 4 weeks from 15 December end on 11 January. Where the
 * month they'd end in has no such day, its last day comes off too, so 1
 * month from 31 January ends on 27 February.
 */
export const lastDayWithin = (
  iso: string,
  { count, unit }: { count: number; unit: "weeks" | "months" | "years" },
) =>
  addDays(
    unit === "weeks"
      ? addDays(iso, 7 * count)
      : addMonths(iso, unit === "years" ? 12 * count : count),
    -1,
  );

/** Whether `value` is a real ISO `YYYY-MM-DD` date. */
export const isIsoDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  isoOf(dayNumber(value)) === value;

/**
 * A day in short beside a year from `start` to `end`: without its own year
 * where that can only be one, in a year within one calendar year.
 */
export const dayBesideText = (
  iso: string,
  { start, end }: { start: string; end: string },
) =>
  iso > end || start.slice(0, 4) !== end.slice(0, 4)
    ? formatDate(iso)
    : formatDate(iso, { year: false });

/** Months as the pages say them: "1 month", "3 months". */
export const monthsText = (months: number) =>
  `${months} ${months === 1 ? "month" : "months"}`;

/** `dates`, in order, days in a row joined: "15–16 Jun 2027, 2 Aug 2027". */
export function datesNamed(dates: readonly string[]) {
  const runs: { first: string; last: string }[] = [];
  for (const date of dates) {
    const run = runs.at(-1);
    if (run && dayNumber(date) === dayNumber(run.last) + 1) run.last = date;
    else runs.push({ first: date, last: date });
  }
  return runs
    .map(({ first, last }) =>
      partsOf(first).year === partsOf(last).year
        ? `${formatDateRange(first, last)} ${partsOf(last).year}`
        : formatDateRange(first, last),
    )
    .join(", ");
}

/** A date before any there is, and one after: a span without that end. */
export const beginning = "0001-01-01";
export const endless = "9999-12-31";
