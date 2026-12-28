/**
 * Adjustments to a Rolling period (ADR 0103): an Administrator's amount on
 * a date, which counts by that date alone (`rolling-periods.ts`), in the
 * Type's unit today, and in words. Pure and client-safe.
 */
import { amountIn, averageWorkingDays } from "./average-working-day.ts";
import { shortDayText } from "./days.ts";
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
  /** Signed, never 0: halves of Working days, whole calendar days, or whole minutes for hours. */
  amount: number;
  reason: string;
  /** When it was made, an ISO timestamp. */
  madeAt: string;
  /** The Administrator who made it. */
  madeBy: { name: string };
}

/**
 * Those of `adjustments` to the Type with `typeId`, in `unit`, what it
 * counts in today: one made in another is converted at the Worker's
 * average working day and days a week on its date, by their `patterns` and `policy`'s
 * Standard day.
 */
export function rollingAdjustmentsIn(
  adjustments: readonly RollingAdjustment[],
  typeId: string,
  unit: LeaveYearUnit,
  {
    policy,
    patterns = [],
  }: {
    policy: Pick<EffectivePolicy, "standardDay">;
    patterns?: readonly WorkingPattern[] | undefined;
  },
): RollingAdjustment[] {
  const averageOn = averageWorkingDays(patterns, policy.standardDay.minutes);
  return adjustments
    .filter((adjustment) => adjustment.typeId === typeId)
    .map((adjustment) => ({
      ...adjustment,
      unit,
      amount: amountIn(
        adjustment.amount,
        adjustment.unit,
        unit,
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
  `${amount < 0 ? "Took away" : "Added"} ${countedText(amount, unit)} on ${shortDayText(date)}: “${reason}”.`;
