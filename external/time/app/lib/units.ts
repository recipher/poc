/**
 * Counted days in their unit (ADR 0084, Time v5): leave counted in weeks
 * counts calendar days, every other Time off Working days, or in hours
 * their minutes, never added together. How an amount in any reads, and how
 * weeks and days typed are read. Pure and client-safe.
 */
import type { StandingDay } from "./balances.ts";
import { daysText, type Unit, weeksText } from "./policies.ts";
import { dayOf, type WorkingCalendar } from "./working-days.ts";

/**
 * Minutes as hours and minutes, everywhere Time writes hours: "74h 19m",
 * "4h" with no minutes, "45m" under an hour, "−3h 15m" below nothing.
 */
export function hoursText(minutes: number) {
  const sign = minutes < 0 ? "−" : "";
  const size = Math.abs(minutes);
  const hours = Math.floor(size / 60);
  const rest = size % 60;
  if (hours === 0 && rest > 0) return `${sign}${rest}m`;
  return rest === 0 ? `${sign}${hours}h` : `${sign}${hours}h ${rest}m`;
}

/**
 * What leave counted in `unit` comes to, in words: in weeks and days for
 * leave counted in weeks, whose `count` is calendar days ("1 week 5
 * days", never rounded, and none as "0 weeks"); in days for leave
 * counted in Working days; in hours for leave counted in hours, whose
 * `count` is minutes. The amount's size: a deficit reads as its days over.
 */
export function countedText(count: number, unit: Unit) {
  const amount = Math.abs(count);
  if (unit === "days") return daysText(amount);
  if (unit === "hours") return hoursText(amount);
  const weeks = Math.floor(amount / 7);
  const days = amount % 7;
  if (weeks === 0) return days === 0 ? weeksText(0) : daysText(days);
  return days === 0
    ? weeksText(weeks)
    : `${weeksText(weeks)} ${daysText(days)}`;
}

/** As `countedText`, with a minus sign below nothing: "−1 week 2 days". */
export const signedCountedText = (count: number, unit: Unit) =>
  `${count < 0 ? "−" : ""}${countedText(count, unit)}`;

/** Whether `count` in `unit` reads as one: "1 day", "1 week". */
export const isOne = (count: number, unit: Unit) =>
  unit === "hours" ? false : count === 1 || (unit === "weeks" && count === 7);

/**
 * Weeks and days as typed, both signed alike, as days; 0 for neither;
 * nothing when either isn't a number, the weeks aren't whole, the days
 * aren't whole (or, unless `whole`, half), or they differ in sign.
 */
export function weeksAndDaysOf(
  weeks: string | undefined,
  days: string | undefined,
  whole: boolean,
) {
  const numberOf = (value: string | undefined) =>
    value === undefined || value.trim() === "" ? 0 : Number(value);
  const w = numberOf(weeks);
  const d = numberOf(days);
  if (!Number.isInteger(w) || !Number.isFinite(d)) return undefined;
  if (!Number.isInteger(d * (whole ? 1 : 2))) return undefined;
  if ((w < 0 && d > 0) || (w > 0 && d < 0)) return undefined;
  return w * 7 + d;
}

/**
 * The Working days of counted `days` in their units, by `calendar`, which
 * must hold their years: a day counted in Working days as it is, and one
 * of leave in weeks only where it's a Working day.
 */
export const workingDaysOf = (
  days: readonly (StandingDay & { unit: Unit })[],
  calendar: WorkingCalendar,
): StandingDay[] =>
  days
    .filter(
      ({ unit, date }) =>
        unit !== "weeks" || dayOf(calendar, date).kind === "working",
    )
    .map(({ typeId, state, date, amount }) => ({
      typeId,
      state,
      date,
      amount,
    }));
