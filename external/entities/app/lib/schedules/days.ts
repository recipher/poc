/**
 * ISO `YYYY-MM-DD` dates as whole days, in UTC: the Schedule calculation's
 * arithmetic, with no time zone and no dependency.
 */

import type { IsoWeekday } from "@poc/ui/lib/working-weeks";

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

/** The ISO date of `day` in `month` (1 to 12, 13 the next January) of `year`. */
export const isoFrom = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);

/** The last day of the month `iso` is in. */
export const monthEnd = (iso: string) => {
  const { year, month } = partsOf(iso);
  return isoFrom(year, month + 1, 0);
};
