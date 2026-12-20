/** Monthly Accrual (ADR 0097). Worked out when read, in days or minutes. */
import { addDays, addMonths } from "./days.ts";
import type { LeaveYearBounds } from "./leave-year.ts";

/** A share of the Allowance, earned on its date, fractions kept. */
export interface Share {
  on: string;
  amount: number;
}

/**
 * A twelfth of the Allowance each month of this Worker's Leave year.
 * Its last share makes the year's total exactly the upfront Entitlement's
 * Allowance part, including any rounding up.
 */
export function monthlyShares(
  bounds: LeaveYearBounds,
  allowance: number,
  total: number,
): Share[] {
  const shares: Share[] = [];
  let earned = 0;
  for (let month = 1; month < 12; month++) {
    const on = addDays(addMonths(bounds.start, month), -1);
    const amount = allowance / 12;
    shares.push({ on, amount });
    earned += amount;
  }
  shares.push({ on: bounds.end, amount: total - earned });
  return shares;
}
