/**
 * A Requirement's Season (ADR 0099): the part of each year its Block must
 * fall in, from one day and month to another, how it's said, and which
 * dates it has in a Leave year. Pure and client-safe: today is always an
 * argument.
 */
import { formatDate } from "@poc/ui/lib/date";

import { addDays, dayNumber, type DaySpan, isoFrom, partsOf } from "./days.ts";
import {
  leaveYearHolding,
  leaveYearsOf,
  type LeaveYearBounds,
} from "./leave-year.ts";
import type { LeaveYear } from "./leave-year-setting.ts";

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

/**
 * A day and month as a Season says it, as `formatDate` says a day: "1
 * May", "30 Sep".
 */
export const dayMonthName = ({ day, month }: DayMonth) =>
  formatDate(isoFrom(2025, month, day), { year: false });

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
 * None where none opens in it, as in a cut-down one's few days (ADR 0106).
 * One from 28 February opens on the 29th where the Leave year does, and not
 * in one that ends on that 28th: years that start on the last day of
 * February would otherwise hold two of its openings, then none (ADR 0104).
 */
export function seasonIn(
  season: Season,
  bounds: LeaveYearBounds,
): DaySpan | undefined {
  const { year } = partsOf(bounds.start);
  return [year, year + 1]
    .map((opens) => {
      const its = seasonFrom(season, opens);
      const lastOfFebruary = isoFrom(opens, 3, 0);
      const startsThen =
        lastOfFebruary === bounds.start ||
        lastOfFebruary === addDays(bounds.end, 1);
      return startsThen && addDays(its.firstDay, 1) === lastOfFebruary
        ? { ...its, firstDay: lastOfFebruary }
        : its;
    })
    .find(({ firstDay }) => firstDay >= bounds.start && firstDay <= bounds.end);
}

/**
 * A Season's own dates, always with their year: "1 May–30 Sep 2027", or
 * across 31 December "1 Nov 2026 – 31 Mar 2027".
 */
export const seasonDatesText = ({ firstDay, lastDay }: DaySpan) =>
  partsOf(firstDay).year === partsOf(lastDay).year
    ? `${formatDate(firstDay, { year: false })}–${formatDate(lastDay)}`
    : `${formatDate(firstDay)} – ${formatDate(lastDay)}`;

/**
 * `season` in dates, for the Leave year starting on `leaveYear` that's
 * open on `today`: "For the Leave year from 1 Sep 2026: 1 May–30 Sep
 * 2027", or across 31 December "… 1 Nov 2026 – 31 Mar 2027". Where each
 * Worker's goes by their Start date there's no one Leave year to name, so
 * it's the Season open `today`, or the next: "Next: 1 May–31 Oct 2027, for
 * the Leave year each Worker is in on 1 May 2027."
 */
export function seasonExampleText(
  season: Season,
  leaveYear: LeaveYear,
  today: string,
) {
  if (leaveYear.from === "startDate") {
    const { year } = partsOf(today);
    // One across 31 December may have opened last year.
    const its = [year - 1, year, year + 1]
      .map((opens) => seasonFrom(season, opens))
      .find(({ lastDay }) => lastDay >= today)!;
    const [when, is] = its.firstDay <= today ? ["Now", "was"] : ["Next", "is"];
    return `${when}: ${seasonDatesText(its)}, for the Leave year each Worker ${is} in on ${formatDate(its.firstDay)}.`;
  }
  // No one Worker's: as for one who starts today, with none closed.
  const { bounds } = leaveYearHolding(
    leaveYearsOf({ leaveYear, startDate: today, carryOvers: [] }),
    today,
  );
  return `For the Leave year from ${formatDate(bounds.start)}: ${seasonDatesText(seasonIn(season, bounds)!)}`;
}
