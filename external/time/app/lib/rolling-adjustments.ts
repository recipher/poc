/**
 * Adjustments to a Rolling period (ADR 0103): an Administrator's amount on
 * a date, which counts by that date alone (`rolling-periods.ts`), in the
 * Type's unit today, and in words. Pure and client-safe.
 */
import { formatDate } from "@poc/ui/lib/date";
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";

import {
  type AmountUnit,
  amountIn,
  averageWorkingDays,
} from "./average-working-day.ts";
import { type DayCount, dayCountField } from "./day-counts.ts";
import type { EffectivePolicy } from "./effective-policy.ts";
import type { LeaveYearUnit } from "./policies.ts";
import { countedText } from "./units.ts";
import type { WorkingPattern } from "./working-patterns.ts";

/** An Adjustment to a Worker's Rolling periods of a Type. */
export interface RollingAdjustment {
  id: string;
  typeId: string;
  /** The day it counts by. */
  date: string;
  unit: LeaveYearUnit;
  /** The Day count it was made by, in calendar days: every day where missing. */
  dayCount?: DayCount;
  /** Signed, never 0: halves of Working days, whole calendar days, or whole minutes for hours. */
  amount: number;
  reason: string;
  /** When it was made, an ISO timestamp. */
  madeAt: string;
  /** The Administrator who made it. */
  madeBy: { name: string };
}

/**
 * Those of `adjustments` to the Type with `typeId`, in what it `counts` in
 * today: one made in another unit, or by a Day count with another number of days a
 * week, is converted at the Worker's average working day and days a week on
 * its date, by their `patterns`, or their `workingWeek` without one, and
 * `policy`'s Standard day.
 */
export function rollingAdjustmentsIn(
  adjustments: readonly RollingAdjustment[],
  typeId: string,
  counts: AmountUnit,
  {
    policy,
    patterns = [],
    workingWeek,
  }: {
    policy: Pick<EffectivePolicy, "standardDay">;
    patterns?: readonly WorkingPattern[] | undefined;
    workingWeek: readonly IsoWeekday[];
  },
): RollingAdjustment[] {
  const averageOn = averageWorkingDays(
    patterns,
    policy.standardDay.minutes,
    workingWeek.length,
  );
  return adjustments
    .filter((adjustment) => adjustment.typeId === typeId)
    .map(({ dayCount, ...adjustment }) => ({
      ...adjustment,
      unit: counts.unit,
      ...dayCountField(counts.dayCount),
      amount: amountIn(
        adjustment.amount,
        { unit: adjustment.unit, dayCount },
        counts,
        averageOn(adjustment.date),
      ),
    }));
}

/** One in words, as its Worker reads it: "Added 1 day on 1 Mar 2027: “A long journey”." */
export const rollingAdjustmentText = ({
  amount,
  unit,
  date,
  reason,
}: Pick<RollingAdjustment, "amount" | "unit" | "date" | "reason">) =>
  `${amount < 0 ? "Took away" : "Added"} ${countedText(amount, unit)} on ${formatDate(date)}: “${reason}”.`;
