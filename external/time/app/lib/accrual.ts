/** Monthly Accrual (ADR 0097). Worked out when read, in days or minutes. */
import { addDays, addMonths, dayNumber } from "./days.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import type { WaitingPeriod } from "./policies.ts";

/** A share of the Allowance, earned on its date, fractions kept. */
export interface Share {
  on: string;
  amount: number;
}

/** A run of days employed, from and to inclusive, at one pro-rating ratio. */
export interface EmployedPeriod {
  from: string;
  to: string;
  ratio: number;
}

/** The calendar days `period` and `from`–`to` share, times its ratio. */
const weightedDays = (period: EmployedPeriod, from: string, to: string) => {
  const first = period.from > from ? period.from : from;
  const last = period.to < to ? period.to : to;
  return last < first
    ? 0
    : (dayNumber(last) - dayNumber(first) + 1) * period.ratio;
};

/**
 * A twelfth of the Allowance at the end of each month of the Leave year
 * `bounds`, weighted by the calendar days of the month in `periods`, the
 * days employed in order, each at its Working pattern's ratio. Months
 * before the first period earn nothing. The month holding the last
 * period's end, the Leaving date or the year's end, earns on that day
 * whatever makes the year's total exactly `total`, the upfront
 * Entitlement's Allowance part, including any rounding up.
 */
export function monthlyShares(
  bounds: LeaveYearBounds,
  allowance: number,
  total: number,
  periods: readonly EmployedPeriod[],
): Share[] {
  const from = periods[0]?.from;
  const to = periods.at(-1)?.to;
  if (from === undefined || to === undefined) return [];
  const shares: Share[] = [];
  let earned = 0;
  for (let month = 1; month < 12; month++) {
    const first = addMonths(bounds.start, month - 1);
    const on = addDays(addMonths(bounds.start, month), -1);
    if (on >= to) break;
    if (on < from) continue;
    const days = dayNumber(on) - dayNumber(first) + 1;
    const worked = periods.reduce(
      (sum, period) => sum + weightedDays(period, first, on),
      0,
    );
    const amount = ((allowance / 12) * worked) / days;
    shares.push({ on, amount });
    earned += amount;
  }
  shares.push({ on: to, amount: total - earned });
  return shares;
}

/**
 * The day a Waiting period of `length` `unit`s from `startDate` ends,
 * the first day after it: what was waited for is the Worker's from then,
 * and under the first variant earning starts then (ADR 0097).
 */
export function waitingPeriodEndOf(
  startDate: string,
  { length, unit }: Pick<WaitingPeriod, "length" | "unit">,
) {
  return unit === "months"
    ? addMonths(startDate, length)
    : addDays(startDate, unit === "weeks" ? length * 7 : length);
}
