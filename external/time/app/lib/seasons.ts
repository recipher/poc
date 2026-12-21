/**
 * A Requirement's Season (ADR 0099): the part of each year its Block must
 * fall in, from one day and month to another, how it's said, and which
 * dates it has in a Leave year. Pure and client-safe: today is always an
 * argument.
 */
import { dayNumber, isoFrom, partsOf } from "./days.ts";
import {
  leaveYearBounds,
  leaveYearOn,
  type LeaveYearBounds,
} from "./leave-year.ts";
import { type LeaveYear, monthNames } from "./policies.ts";

/** A day and month of every year: 1 to 31, and 1 to 12. */
export interface DayMonth {
  day: number;
  month: number;
}

/**
 * A Season: the part of each year a Requirement's Block must fall in,
 * from one day and month to another, shorter than a year, never on 29
 * February. One whose end comes before its start in the year crosses 31
 * December.
 */
export interface Season {
  from: DayMonth;
  to: DayMonth;
}

/** A month as a Season says it: "Sep", "May". */
const monthShortText = (month: number) =>
  (monthNames[month - 1] ?? "").slice(0, 3);

/** A day and month as a Season says it: "1 May", "30 Sep". */
export const dayMonthName = ({ day, month }: DayMonth) =>
  `${day} ${monthShortText(month)}`;

/** A day with its year as a Season's dates say it: "30 Sep 2027". */
export const seasonDayText = (iso: string) => {
  const { year, month, day } = partsOf(iso);
  return `${day} ${monthShortText(month)} ${year}`;
};

/** The days of `month` in a year that isn't a leap year, never 29 February. */
export const daysInMonth = (month: number) =>
  partsOf(isoFrom(2025, month + 1, 0)).day;

/** Whether `value` is a real day and month, 29 February never one. */
const isDayMonth = ({ day, month }: DayMonth) =>
  Number.isInteger(month) &&
  month >= 1 &&
  month <= 12 &&
  Number.isInteger(day) &&
  day >= 1 &&
  day <= daysInMonth(month);

/**
 * A Season's first and last days from `firstDay` in a year that isn't a
 * leap year: to the first day on or after it with its end's day and
 * month.
 */
function seasonFrom({ from, to }: Season, year: number) {
  const firstDay = isoFrom(year, from.month, from.day);
  const end = isoFrom(year, to.month, to.day);
  return {
    firstDay,
    lastDay: end >= firstDay ? end : isoFrom(year + 1, to.month, to.day),
  };
}

/** A Season's length in calendar days, in a year that isn't a leap year. */
export const seasonDays = (season: Season) => {
  const { firstDay, lastDay } = seasonFrom(season, 2025);
  return dayNumber(lastDay) - dayNumber(firstDay) + 1;
};

/**
 * Whether `season` is one a Requirement may have: real days and months,
 * never 29 February, shorter than a year.
 */
export const isSeason = (season: Season) =>
  isDayMonth(season.from) && isDayMonth(season.to) && seasonDays(season) < 365;

/**
 * The Season `season` of the Leave year `bounds`: the one that opens in
 * it, so it may run past the Leave year's end, and across 31 December.
 */
export function seasonIn(season: Season, bounds: LeaveYearBounds) {
  const { year } = partsOf(bounds.start);
  const opening = seasonFrom(season, year);
  return opening.firstDay >= bounds.start
    ? opening
    : seasonFrom(season, year + 1);
}

/**
 * `season` in dates, for the Leave year starting on `leaveYear` that's
 * open on `today`: "For the Leave year from 1 Sep 2026: 1 May–30 Sep
 * 2027", or across 31 December "… 1 Nov 2026 – 31 Mar 2027".
 */
export function seasonExampleText(
  season: Season,
  leaveYear: LeaveYear,
  today: string,
) {
  const bounds = leaveYearBounds(leaveYear, leaveYearOn(leaveYear, today));
  const { firstDay, lastDay } = seasonIn(season, bounds);
  const dates =
    partsOf(firstDay).year === partsOf(lastDay).year
      ? `${dayMonthName(partsOf(firstDay))}–${seasonDayText(lastDay)}`
      : `${seasonDayText(firstDay)} – ${seasonDayText(lastDay)}`;
  return `For the Leave year from ${seasonDayText(bounds.start)}: ${dates}`;
}
