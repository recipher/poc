/**
 * A Worker's Leave year (ADR 0069): where it starts and ends, and which one
 * a day falls in. A Leave year is named by the calendar year it starts in,
 * as `/my-time-off/:year` addresses it. Pure and client-safe; today is always
 * an argument.
 */
import { addDays, isoFrom, partsOf } from "./days.ts";
import type { LeaveYear } from "./policies.ts";

/** A Leave year's first and last days, both inside it. */
export interface LeaveYearBounds {
  start: string;
  end: string;
}

/**
 * The first and last days of the Leave year that starts in `year`, on the
 * `start` its Effective Policy gives: to the day before the next one starts.
 */
export function leaveYearBounds(
  { day, month }: LeaveYear,
  year: number,
): LeaveYearBounds {
  return {
    start: isoFrom(year, month, day),
    end: addDays(isoFrom(year + 1, month, day), -1),
  };
}

/** The calendar year the Leave year `date` falls in starts in. */
export function leaveYearOn(start: LeaveYear, date: string): number {
  const { year } = partsOf(date);
  return date < leaveYearBounds(start, year).start ? year - 1 : year;
}

/**
 * The Leave year `param`, a page's `:year`, names: the one today falls in
 * when it's missing, and nothing when it isn't a four-digit year, which
 * the page treats as Not found.
 */
export function yearOf(
  param: string | undefined,
  start: LeaveYear,
  today: string,
): number | undefined {
  if (param === undefined) return leaveYearOn(start, today);
  return /^[1-9]\d{3}$/.test(param) ? Number(param) : undefined;
}
