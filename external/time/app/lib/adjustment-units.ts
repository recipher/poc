import {
  amountIn,
  amountsAlike,
  type AmountUnit,
  type AverageDayOn,
} from "./average-working-day.ts";
import type { Adjustment } from "./balances.ts";
import { dayCountField } from "./day-counts.ts";

/**
 * An Adjustment, or a Yearly addition, in the unit `counts` says, converted by
 * the average Working day on `setAt`, when its amount was set.
 */
export function adjustmentIn<
  T extends Pick<Adjustment, "unit" | "dayCount" | "days">,
>(
  adjustment: T,
  setAt: string,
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
      averageOn(setAt.slice(0, 10)),
    ),
  } as T;
}
