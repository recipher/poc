/**
 * The average working day (ADR 0086): what a day is worth, in minutes, on
 * a date, to convert an Adjustment, a Carry-over or Protected days kept
 * in one unit into a Balance in the other. Under a Working pattern, its
 * cycle's total length over its worked days; otherwise the Standard day.
 * Pure and client-safe.
 */
import {
  type DayCount,
  daysCountedAWeek,
  everyDayCounts,
} from "./day-counts.ts";
import type { LeaveYearUnit } from "./policies.ts";
import { byUnit, heldInMinutes, roundedUpIn } from "./unit-facts.ts";
import { patternOn, type WorkingPattern } from "./working-patterns.ts";

/**
 * An average working day, held exactly: `minutes` over `days`, and the days
 * a week they fall on, by which Working days and calendar days convert.
 */
export interface AverageDay {
  minutes: number;
  days: number;
  daysAWeek: number;
}

/** The average working day on a date. */
export type AverageDayOn = (date: string) => AverageDay;

/**
 * The average working day on each date of a Worker with `patterns` and a
 * Standard day of `standardDay` minutes, worked `daysAWeek`.
 */
export const averageWorkingDays =
  (
    patterns: readonly Pick<WorkingPattern, "from" | "minutes">[],
    standardDay: number,
    /** The days a week without a pattern. */
    daysAWeek = 5,
  ): AverageDayOn =>
  (date) => {
    const pattern = patternOn(patterns, date);
    if (!pattern) return { minutes: standardDay, days: 1, daysAWeek };
    const worked = pattern.minutes.filter((length) => length > 0);
    return {
      minutes: worked.reduce((total, length) => total + length, 0),
      days: worked.length,
      daysAWeek: (worked.length * 7) / pattern.minutes.length,
    };
  };

/**
 * What a stored amount is in: its unit and, in calendar days, the Day count
 * it was made by, every day where missing.
 */
export interface AmountUnit {
  unit: LeaveYearUnit;
  dayCount?: DayCount | undefined;
}

/** How many calendar days a week of `amount`'s unit counts. */
const daysOfWeekIn = ({ dayCount = everyDayCounts }: AmountUnit) =>
  daysCountedAWeek(dayCount);

/** Whether an amount means the same in `one` as in `other`, so is never converted. */
export const amountsAlike = (one: AmountUnit, other: AmountUnit) =>
  one.unit === other.unit &&
  (one.unit !== "calendarDays" || daysOfWeekIn(one) === daysOfWeekIn(other));

/**
 * `amount` in `from` restated in `to` at the average working day
 * `average`: days into hours rounded up to a minute, hours into days up to
 * a half day, up meaning towards more, so a negative amount rounds
 * towards nothing; to and from calendar days, seven a week, or six where the
 * Day count leaves the rest day out, to the days worked in one, up to a whole
 * calendar day (ADR 0119). Worked in whole numbers, so an exact result stays
 * exact.
 */
export function amountIn(
  amount: number,
  made: LeaveYearUnit | AmountUnit,
  wanted: LeaveYearUnit | AmountUnit,
  { minutes, days, daysAWeek }: AverageDay,
): number {
  const [was, is] = [made, wanted].map((one) =>
    typeof one === "string" ? { unit: one } : one,
  ) as [AmountUnit, AmountUnit];
  if (amountsAlike(was, is)) return amount;
  const { unit: from } = was;
  const { unit: to } = is;
  const [weekWas, weekIs] = [was, is].map(daysOfWeekIn) as [number, number];
  if (from === "calendarDays") {
    if (to === "calendarDays") {
      return roundedUpIn(to, (amount * weekIs) / weekWas);
    }
    const worked = (amount * daysAWeek) / weekWas;
    return roundedUpIn(
      to,
      heldInMinutes(to) ? (worked * minutes) / days : worked,
    );
  }
  return byUnit(to, {
    calendarDays: () => {
      const worked = heldInMinutes(from) ? (amount * days) / minutes : amount;
      return roundedUpIn(to, (worked * weekIs) / daysAWeek);
    },
    days: () => Math.ceil((amount * 2 * days) / minutes) / 2,
    hours: () => Math.ceil((Math.round(amount * 2) * minutes) / (2 * days)),
  });
}
