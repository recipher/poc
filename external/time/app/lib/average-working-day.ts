/**
 * The average working day (ADR 0086): what a day is worth, in minutes, on
 * a date, to convert an Adjustment, a Carry-over or Protected days kept
 * in one unit into a Balance in the other. Under a Working pattern, its
 * cycle's total length over its worked days; otherwise the Standard day.
 * Pure and client-safe.
 */
import {
  byUnit,
  heldInMinutes,
  type LeaveYearUnit,
  roundedUpIn,
} from "./policies.ts";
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
 * `amount` in `from` restated in `to` at the average working day
 * `average`: days into hours rounded up to a minute, hours into days up to
 * a half day, up meaning towards more, so a negative amount rounds
 * towards nothing; to and from calendar days, seven a week to the days
 * worked in one, up to a whole calendar day (ADR 0119). Worked in whole numbers, so an exact result stays
 * exact.
 */
export function amountIn(
  amount: number,
  from: LeaveYearUnit,
  to: LeaveYearUnit,
  { minutes, days, daysAWeek }: AverageDay,
): number {
  if (from === to) return amount;
  if (from === "calendarDays") {
    const worked = (amount * daysAWeek) / 7;
    return roundedUpIn(
      to,
      heldInMinutes(to) ? (worked * minutes) / days : worked,
    );
  }
  return byUnit(to, {
    calendarDays: () => {
      const worked = heldInMinutes(from) ? (amount * days) / minutes : amount;
      return roundedUpIn(to, (worked * 7) / daysAWeek);
    },
    days: () => Math.ceil((amount * 2 * days) / minutes) / 2,
    hours: () => Math.ceil((Math.round(amount * 2) * minutes) / (2 * days)),
  });
}
