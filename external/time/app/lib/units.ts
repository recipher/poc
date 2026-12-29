/**
 * Counted days in their unit (ADR 0084, 0086): leave counted in weeks
 * or calendar days counts calendar days, every other Time off Working
 * days, or in hours their minutes, never added together. How an amount in any reads, and how
 * weeks and days typed are read. Pure and client-safe.
 */
import type { StandingDay } from "./balances.ts";
import {
  calendarDaysText,
  daysText,
  hoursText,
  weeksText,
} from "./policies.ts";
import {
  byUnit,
  countsEveryDay,
  heldInMinutes,
  type Unit,
} from "./unit-facts.ts";
import { dayOf, type WorkingCalendar } from "./working-days.ts";

/**
 * What leave counted in `unit` comes to, in words: in weeks and days for
 * leave counted in weeks, whose `count` is calendar days ("1 week 5
 * days", never rounded, and none as "0 weeks"); "15 calendar days" for
 * leave counted in them; in days for leave counted in Working days; in hours for leave counted in hours, whose
 * `count` is minutes. The amount's size: a deficit reads as its days over.
 */
export function countedText(count: number, unit: Unit) {
  const amount = Math.abs(count);
  return byUnit(unit, {
    days: () => daysText(amount),
    hours: () => hoursText(amount),
    weeks: () => weeksAndDaysText(amount),
    calendarDays: () => calendarDaysText(amount),
  });
}

/** Calendar days in weeks and the rest: "1 week 5 days", "0 weeks". */
function weeksAndDaysText(amount: number) {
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

/**
 * What's left before and after, in `unit`: "22 days → 8 days over", below
 * nothing said as over.
 */
export const fromToAmounts = (from: number, to: number, unit: Unit) => {
  const text = (left: number) =>
    `${countedText(left, unit)}${left < 0 ? " over" : ""}`;
  return `${text(from)} → ${text(to)}`;
};

/** Whether `count` in `unit` reads as one: "1 day", "1 week". */
export const isOne = (count: number, unit: Unit) =>
  byUnit(unit, {
    days: () => count === 1,
    hours: () => false,
    weeks: () => count === 1 || count === 7,
    calendarDays: () => count === 1,
  });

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
 * Hours and minutes as typed, both signed alike, as whole minutes; 0 for
 * neither; nothing when either isn't a whole number, the minutes are 60
 * or more, or they differ in sign.
 */
export function hoursAndMinutesOf(
  hours: string | undefined,
  minutes: string | undefined,
) {
  const numberOf = (value: string | undefined) =>
    value === undefined || value.trim() === "" ? 0 : Number(value);
  const h = numberOf(hours);
  const m = numberOf(minutes);
  if (!Number.isInteger(h) || !Number.isInteger(m)) return undefined;
  if (Math.abs(m) >= 60) return undefined;
  if ((h < 0 && m > 0) || (h > 0 && m < 0)) return undefined;
  return h * 60 + m;
}

/** `count` as a whole number of `size` and the rest, signed alike, as typed. */
export const splitBy = (count: number, size: number): [string, string] => {
  const whole = Math.trunc(count / size);
  return [String(whole), String(count - whole * size)];
};

/**
 * The Working days of counted `days` in their units, by `calendar`, which
 * must hold their years: a day counted in Working days as it is, and one
 * of leave in weeks or calendar days only where it's a Working day.
 */
export const workingDaysOf = (
  days: readonly (StandingDay & { unit: Unit })[],
  calendar: WorkingCalendar,
): StandingDay[] =>
  days
    .filter(
      ({ unit, date }) =>
        !countsEveryDay(unit) || dayOf(calendar, date).kind === "working",
    )
    .map(({ typeId, state, date, amount, minutes }) => ({
      typeId,
      state,
      date,
      amount,
      minutes,
    }));

/**
 * Counted days as a Balance in `unit` counts them: in hours each one's
 * minutes, else its day count.
 */
export const dayInUnit =
  (unit: Unit) =>
  <T extends { amount: number; minutes: number }>(day: T): T =>
    heldInMinutes(unit) ? { ...day, amount: day.minutes } : day;
