/**
 * A Worker's Types counted per Rolling period as Entitlements adjusts them
 * (ADR 0103): how much each gives today and what's left, which days an
 * Adjustment dated on any day would count for, and which are over with it
 * and without it, all by `rolling-periods.ts`. Pure and client-safe.
 */
import { formatDate } from "@poc/ui/lib/date";

import type { StandingDay } from "./balances.ts";
import { dayCountOf } from "./day-counts.ts";
import { datesNamed } from "./days.ts";
import type { EffectivePolicy, proRateByOf } from "./effective-policy.ts";
import type { ProRateBy } from "./pro-rating.ts";
import {
  type RollingAdjustment,
  rollingAdjustmentsIn,
} from "./rolling-adjustments.ts";
import { type RollingOffered, rollingOfferedOf } from "./rolling-asking.ts";
import {
  type DatedAmount,
  onePeriodText,
  periodDatesText,
  type RollingLeave,
  rollingLeaveOf,
} from "./rolling-periods.ts";
import type { RollingSetting } from "./rolling-setting.ts";

/** One Type of a Worker's counted per Rolling period, to adjust. */
export interface RollingEntitlement {
  typeId: string;
  typeName: string;
  /** What it's worked out from, its Adjustments' amounts and dates included. */
  rolling: RollingOffered;
  patterns: ProRateBy["patterns"];
  /** Each Adjustment to it, by date, in the unit it counts in today. */
  adjustments: RollingAdjustment[];
}

/**
 * Each Type `policy` counts per Rolling period, from the Worker's Standing
 * `days` in every Leave year with neither an Occasion nor an Arrival, their
 * `adjustments` to Rolling periods, and their `calendar`.
 */
export function rollingEntitlementsOf(
  policy: Pick<EffectivePolicy, "types" | "fullTimeWeek" | "standardDay">,
  {
    days,
    adjustments,
    calendar,
  }: {
    days: readonly StandingDay[];
    adjustments: readonly RollingAdjustment[];
    calendar: Parameters<typeof proRateByOf>[1];
  },
): RollingEntitlement[] {
  const offered = rollingOfferedOf(policy, days, adjustments, calendar);
  const { patterns = [] } = calendar;
  return policy.types.flatMap(({ type }) => {
    const rolling = offered.get(type.id);
    return rolling
      ? [
          {
            typeId: type.id,
            typeName: type.name,
            rolling,
            patterns,
            adjustments: rollingAdjustmentsIn(
              adjustments,
              type.id,
              {
                unit: rolling.setting.unit ?? "days",
                dayCount: dayCountOf(rolling.setting),
              },
              { policy, ...calendar },
            ),
          },
        ]
      : [];
  });
}

/** What `entitlement` comes to on `today`, with `more`, one yet to be made. */
export const rollingLeaveWith = (
  { rolling, patterns }: Pick<RollingEntitlement, "rolling" | "patterns">,
  today: string,
  more?: DatedAmount,
) =>
  rollingLeaveOf({
    ...rolling,
    adjustments: [...rolling.adjustments, ...(more ? [more] : [])],
    patterns,
    today,
  });

/**
 * Which days an Adjustment dated `dated` counts for: "It counts for each day
 * from 1 Mar 2027 to 29 Feb 2028."; or forward, the 12 months it counts in,
 * or that it waits for leave to start them.
 */
export function countsForText(
  leave: Pick<RollingLeave, "adjustmentPeriod">,
  { length, runs }: Pick<RollingSetting, "length" | "runs">,
  dated: string,
) {
  const counts = leave.adjustmentPeriod(dated);
  if (runs === "backward" && counts) {
    return `It counts for each day from ${formatDate(counts.start)} to ${formatDate(counts.end)}.`;
  }
  const period = onePeriodText(length);
  if (!counts) {
    return `It waits for a new ${period}, which the first day taken starts: the one that holds its date, or the next after it.`;
  }
  return `It counts in the ${period} ${periodDatesText(counts)}${dated < counts.start ? ", the next to start after its date" : ""}.`;
}

/**
 * The days of `leave` that are over, and how to date an Adjustment that
 * clears them; nothing where none is.
 */
export function overNowText(
  leave: Pick<RollingLeave, "days">,
  { length, runs }: Pick<RollingSetting, "length" | "runs">,
) {
  const over = overDatesOf(leave);
  if (over.length === 0) return undefined;
  const [day, them] =
    over.length === 1 ? ["that day", "it"] : ["those days", "them"];
  return `Over now: ${datesNamed(over)}. To clear ${them}, date it ${
    runs === "backward"
      ? `on or before ${day}`
      : `in the ${onePeriodText(length)} ${over.length === 1 ? "it’s" : "they’re"} in`
  }.`;
}

/**
 * The days over with an Adjustment made, where `before` is what it's made
 * to and `after` has it; nothing where no day is over in either.
 */
export function overWithText(
  before: Pick<RollingLeave, "days">,
  after: Pick<RollingLeave, "days">,
) {
  const over = overDatesOf(after);
  if (over.length > 0) return `Over with it: ${datesNamed(over)}.`;
  return overDatesOf(before).length > 0
    ? "With it, no day is over."
    : undefined;
}

/** The dates of the days of `leave` that are over, in order. */
const overDatesOf = ({ days }: Pick<RollingLeave, "days">) =>
  days.filter(({ over }) => over > 0).map(({ date }) => date);
