/**
 * An Adjustment to a Leave year in the unit and Day count its Type counts in
 * today. Pure and client-safe.
 */
import {
  amountIn,
  amountsAlike,
  type AmountUnit,
  type AverageDayOn,
} from "./average-working-day.ts";
import type { Adjustment } from "./balances.ts";
import { dayCountField } from "./day-counts.ts";

/**
 * `adjustment` in `counts`' unit, converted from the unit and Day count it was
 * made in at the average working day on the day it was made.
 */
export function adjustmentIn<T extends Adjustment>(
  adjustment: T,
  counts: AmountUnit,
  averageOn: AverageDayOn,
): T {
  const from = {
    unit: adjustment.unit ?? "days",
    dayCount: adjustment.dayCount,
  };
  if (amountsAlike(from, counts)) return adjustment;
  const { unit } = counts;
  const rest = { ...adjustment };
  delete rest.unit;
  delete rest.dayCount;
  return {
    ...rest,
    ...(unit !== "days" && { unit }),
    ...dayCountField(counts.dayCount),
    days: amountIn(
      adjustment.days,
      from,
      counts,
      averageOn(adjustment.madeAt.slice(0, 10)),
    ),
  } as T;
}
