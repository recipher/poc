/**
 * ISO `YYYY-MM-DD` dates as whole days, in UTC, with no time zone and no
 * dependency: Entities' Schedule arithmetic (`app/lib/schedules/days.ts`
 * there), and how Time's pages word a day. Client-safe.
 */

/** A run of days, such as Time off's, from its first to its last, ISO, inclusive. */
export interface DaySpan {
  firstDay: string;
  lastDay: string;
}

/** Whether `a` and `b` share a day. */
export const overlaps = (a: DaySpan, b: DaySpan) =>
  a.firstDay <= b.lastDay && a.lastDay >= b.firstDay;

/** An ISO weekday: Monday 1 to Sunday 7. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** Every ISO weekday, Monday first. */
export const isoWeekdays: readonly IsoWeekday[] = [1, 2, 3, 4, 5, 6, 7];

/**
 * The Working week of a Country Time holds no Working week Copy of
 * (ADR 0122): Monday to Friday.
 */
export const mondayToFriday: readonly IsoWeekday[] = [1, 2, 3, 4, 5];

const msPerDay = 24 * 60 * 60 * 1000;

/** `iso` as days since 1970-01-01. */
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

const formatted = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", {
    ...options,
    timeZone: "UTC",
  });
  // en-GB writes September in short as "Sept"; Time writes "Sep", as a
  // Season does.
  return (iso: string) =>
    format
      .formatToParts(Date.parse(`${iso}T00:00:00Z`))
      .map(({ type, value }) =>
        type === "month" && value === "Sept" ? "Sep" : value,
      )
      .join("");
};

const weekdayText = formatted({ weekday: "long" });
/** A day in full without its weekday: "31 December 2027". */
export const fullDayText = formatted({
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** A day as the pages say it in full: "Friday 25 December 2026". */
export const dayText = (iso: string) =>
  `${weekdayText(iso)} ${fullDayText(iso)}`;

/** A month and its year, as a calendar heads it: "December 2026". */
export const monthText = formatted({ month: "long", year: "numeric" });

/** A day in short: "25 Dec 2026". */
export const shortDayText = formatted({
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** A day's weekday in short: "Wed". */
export const shortWeekdayText = formatted({ weekday: "short" });
/** A day's month in short: "Aug". */
export const shortMonthText = formatted({ month: "short" });
/** A day in short without its year: "31 Mar". */
export const dayMonthText = formatted({ day: "numeric", month: "short" });

/**
 * A day in short beside a year from `start` to `end`: without its own year
 * where that can only be one, in a year within one calendar year.
 */
export const dayBesideText = (
  iso: string,
  { start, end }: { start: string; end: string },
) =>
  iso > end || start.slice(0, 4) !== end.slice(0, 4)
    ? shortDayText(iso)
    : dayMonthText(iso);

/** A day with its weekday, in short and without its year: "Wed 26 Aug". */
export const weekdayShortText = (iso: string) =>
  `${shortWeekdayText(iso)} ${dayMonthText(iso)}`;

/**
 * Dates from `firstDay` to `lastDay` in short: "4 Aug", "4–29 Aug", "28
 * Jul – 4 Aug", or across a year "28 Dec 2026 – 4 Jan 2027".
 */
export function datesText(firstDay: string, lastDay: string) {
  if (firstDay === lastDay) return dayMonthText(firstDay);
  const first = partsOf(firstDay);
  const last = partsOf(lastDay);
  if (first.year !== last.year) {
    return `${shortDayText(firstDay)} – ${shortDayText(lastDay)}`;
  }
  if (first.month !== last.month) {
    return `${dayMonthText(firstDay)} – ${dayMonthText(lastDay)}`;
  }
  return `${first.day}–${dayMonthText(lastDay)}`;
}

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
        ? `${datesText(first, last)} ${partsOf(last).year}`
        : datesText(first, last),
    )
    .join(", ");
}

/** A date before any there is, and one after: a span without that end. */
export const beginning = "0001-01-01";
export const endless = "9999-12-31";
