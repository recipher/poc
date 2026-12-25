/**
 * Why a Leave year starts late, in words: the one place that says whether
 * it's by the Start date, a Waiting period or a cut-down year (ADR 0104,
 * ADR 0106), as `employedFrom` found it. Pure and client-safe.
 */
import type { LateStart } from "./accrual.ts";
import { shortDayText } from "./days.ts";

/** What each reason calls the day. */
const lateStartNames = {
  startDate: "the Start date",
  waitingPeriod: "the day after the Waiting period",
  cutDown: "the day after the last Leave year that had ended",
} as const satisfies Record<LateStart["reason"], string>;

/** A late start in a sentence: "the Start date, 13 Apr 2026". */
export const lateStartText = ({ day, reason }: LateStart) =>
  `${lateStartNames[reason]}, ${shortDayText(day)}`;

/** `text` as a sentence starts. */
export const asSentence = (text: string) =>
  `${text[0]!.toUpperCase()}${text.slice(1)}`;

/**
 * What a late start `from`, a Leaving date `to`, or both leave of a Leave
 * year, before what comes of it: "The Start date, 13 Apr 2026, leaves 263 of
 * the Leave year’s 365 days, so".
 */
export function leavesOfYearText({
  from,
  to,
  days,
  of,
}: {
  from?: LateStart | undefined;
  to?: string | undefined;
  days: number;
  of: number;
}) {
  const causes = [
    ...(from ? [lateStartText(from)] : []),
    ...(to === undefined ? [] : [`the Leaving date, ${shortDayText(to)}`]),
  ];
  return `${asSentence(causes.join(", and "))}, ${causes.length > 1 ? "leave" : "leaves"} ${days} of the Leave year’s ${of} days, so`;
}

/**
 * The same in brief, beside the whole Allowance: "a part year", "after the
 * Waiting period", or both, where it's also a year they're employed in only
 * from `partway` through.
 */
export const partYearText = (
  { reason }: Pick<LateStart, "reason">,
  partway: boolean,
) =>
  [
    ...(partway ? ["a part year"] : []),
    ...(reason === "waitingPeriod" ? ["after the Waiting period"] : []),
  ].join(" ");
