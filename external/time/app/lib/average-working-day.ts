/**
 * The average working day (ADR 0086): what a day is worth, in minutes, on
 * a date, to convert an Adjustment, a Carry-over or Protected days kept
 * in one unit into a Balance in the other. Under a Working pattern, its
 * cycle's total length over its worked days; otherwise the Standard day.
 * Pure and client-safe.
 */
import { byUnit, type DayUnit } from "./policies.ts";
import { patternOn, type WorkingPattern } from "./working-patterns.ts";

/** An average working day, held exactly: `minutes` over `days`. */
export interface AverageDay {
  minutes: number;
  days: number;
}

/** The average working day on a date. */
export type AverageDayOn = (date: string) => AverageDay;

/**
 * The average working day on each date of a Worker with `patterns` and a
 * Standard day of `standardDay` minutes.
 */
export const averageWorkingDays =
  (
    patterns: readonly Pick<WorkingPattern, "from" | "minutes">[],
    standardDay: number,
  ): AverageDayOn =>
  (date) => {
    const pattern = patternOn(patterns, date);
    if (!pattern) return { minutes: standardDay, days: 1 };
    const worked = pattern.minutes.filter((length) => length > 0);
    return {
      minutes: worked.reduce((total, length) => total + length, 0),
      days: worked.length,
    };
  };

/**
 * `amount` in `from` restated in `to` at the average working day
 * `average`: days into hours rounded up to a minute, hours into days up to
 * a half day, up meaning towards more, so a negative amount rounds
 * towards nothing. Worked in whole numbers, so an exact result stays
 * exact.
 */
export function amountIn(
  amount: number,
  from: DayUnit,
  to: DayUnit,
  { minutes, days }: AverageDay,
): number {
  if (from === to) return amount;
  return byUnit(to, {
    days: () => Math.ceil((amount * 2 * days) / minutes) / 2,
    hours: () => Math.ceil((Math.round(amount * 2) * minutes) / (2 * days)),
  });
}
