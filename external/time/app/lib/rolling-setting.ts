/**
 * How a Policy counts a Type per Rolling period (ADR 0103): its setting,
 * the bounds of one and how its length and direction read. What it comes to
 * for a Worker is `rolling-periods.ts`'s. Pure and client-safe.
 */
import { lengthText } from "./deadlines.ts";
import type { DayCount } from "./day-counts.ts";
import type { LeaveYearUnit } from "./policies.ts";

/** What a Rolling period's length is counted in, months first. */
export const rollingLengthUnits = ["months", "weeks"] as const;

/** What a Rolling period's length is counted in: months or weeks. */
export type RollingLengthUnit = (typeof rollingLengthUnits)[number];

/** The longest a Rolling period may be, by its unit. */
export const mostRollingLength = {
  months: 12,
  weeks: 52,
} as const satisfies Record<RollingLengthUnit, number>;

/**
 * Which way a Rolling period runs: forward from the first day taken, or
 * backward from each day taken.
 */
export const rollingRuns = ["forward", "backward"] as const;

/** Which way a Rolling period runs. */
export type RollingRuns = (typeof rollingRuns)[number];

/** Which way it runs, as the dialog and the cells say it. */
export const rollingRunsTexts = {
  forward: "from the first day taken",
  backward: "back from each day taken",
} as const satisfies Record<RollingRuns, string>;

/**
 * A Type's per-Rolling-period setting (ADR 0103): its unit, or missing to
 * leave it to the layers above; in calendar days, its Day count, every day
 * where missing (ADR 0119); its Allowance in any one period, in whole and
 * half Working days, whole calendar days or whole minutes, 0 allowed; how long a period is
 * and which way it runs; and whether the Allowance is pro-rated by a
 * Working pattern, up as well as down, never in calendar days.
 */
export interface RollingSetting {
  unit?: LeaveYearUnit;
  dayCount?: DayCount;
  allowance: number;
  length: { count: number; unit: RollingLengthUnit };
  runs: RollingRuns;
  proRate: boolean;
}

/** How long a Rolling period is, as the pages say it: "12 months", "1 week". */
export const rollingLengthText = (length: RollingSetting["length"]) =>
  lengthText(length);

/**
 * What a Rolling period's amount is for: "in any 12 months", "in 12 months
 * from the first day taken".
 */
export const rollingSpanText = ({
  length,
  runs,
}: Pick<RollingSetting, "length" | "runs">) =>
  runs === "forward"
    ? `in ${rollingLengthText(length)} ${rollingRunsTexts.forward}`
    : `in any ${rollingLengthText(length)}`;
