/**
 * Time off that counts against nothing (ADR 0103): with neither an
 * Occasion nor an Arrival, while its Type counts per Occasion, as it was
 * entered before the Type did. Worded without saying "Occasion", as a
 * Worker reads it. Pure and client-safe.
 */
import { formatDate } from "@poc/ui/lib/date";

import type { StandingDay } from "./balances.ts";
import { addDays, addMonths } from "./days.ts";
import type { LeaveYearUnit } from "./policies.ts";
import { countedText, dayInUnit, isOne } from "./units.ts";

/** What Time off that counts against nothing says when it's opened. */
export const countsAgainstNothingText = "Doesn’t count against anything";

/** What a Worker has of one Type that counts against nothing. */
export interface Uncounted {
  /** The first of the days looked at. */
  since: string;
  /** What it comes to in `unit`, in hours in minutes. */
  amount: number;
  unit: LeaveYearUnit;
}

/** The first of the last 12 months' days on `today`. */
export const uncountedSince = (today: string) =>
  addDays(addMonths(today, -12), 1);

/**
 * What of the Type with `typeId`, counted in `unit`, is among `days`, a
 * Worker's Standing days with no Occasion or Arrival, from the last 12
 * months on `today` or booked since: none where there's nothing.
 */
export function uncountedOf(
  days: readonly StandingDay[],
  typeId: string,
  unit: LeaveYearUnit,
  today: string,
): Uncounted | undefined {
  const since = uncountedSince(today);
  const amount = days
    .filter((day) => day.typeId === typeId && day.date >= since)
    .map(dayInUnit(unit))
    .reduce((sum, day) => sum + day.amount, 0);
  return amount > 0 ? { since, amount, unit } : undefined;
}

/** `uncounted` of the Type named `typeName`, pointed out. */
export const uncountedText = (
  typeName: string,
  { since, amount, unit }: Uncounted,
) =>
  `${countedText(amount, unit)} of ${typeName} since ${formatDate(since)} ${isOne(amount, unit) ? "doesn’t" : "don’t"} count against anything.`;
