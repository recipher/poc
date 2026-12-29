/**
 * What a Requirement of a Block and one of a total share when they're
 * judged in a Leave year (`requirements.ts`, `totals.ts`): what they're
 * judged by, the part of the year the Worker is employed and how a length
 * is cut down to it, and how one stands. Pure and client-safe: today is
 * always an argument.
 */
import { employedFrom } from "./accrual.ts";
import type { DayCount } from "./day-counts.ts";
import { dayNumber } from "./days.ts";
import { leavesOfYearText } from "./late-start-text.ts";
import type { CutFrom, LeaveYearBounds } from "./leave-year.ts";
import {
  daysAWeekOn,
  epsilon,
  inDays,
  isTotal,
  type Requirement,
  type RuleEmployment,
  type RuleLength,
  ruleText,
  type SchedulingRule,
} from "./scheduling.ts";
import type { TimeOffSpan } from "./time-off.ts";
import type { WorkingCalendar } from "./working-days.ts";

/** How a Requirement stands in a Leave year. */
export type RequirementState = "notYetBooked" | "booked" | "met" | "unmet";

/** What each state reads as, on the card. */
export const requirementStateText = {
  notYetBooked: "not yet booked",
  booked: "booked",
  met: "met",
  unmet: "unmet",
} as const satisfies Record<RequirementState, string>;

/** How one stands, by whether it's `enough`, and its time has `ended`. */
export const standsAs = (enough: boolean, ended: boolean): RequirementState =>
  enough ? (ended ? "met" : "booked") : ended ? "unmet" : "notYetBooked";

/**
 * `pieces` cut to the days from `from` to `to`, a cut end whole: what of
 * them falls inside.
 */
export const piecesWithin = (
  pieces: readonly TimeOffSpan[],
  from: string,
  to: string,
): TimeOffSpan[] =>
  pieces.flatMap((piece) =>
    piece.lastDay < from || piece.firstDay > to
      ? []
      : [
          {
            firstDay: piece.firstDay < from ? from : piece.firstDay,
            lastDay: piece.lastDay > to ? to : piece.lastDay,
            startsAfternoon: piece.firstDay >= from && piece.startsAfternoon,
            endsMorning: piece.lastDay <= to && piece.endsMorning,
          },
        ],
  );

/**
 * Why a Requirement's length is cut down, in a sentence, as "How this
 * Entitlement is made up" says it.
 */
const cutDownText = (
  rule: Requirement,
  length: RuleLength,
  share: Parameters<typeof leavesOfYearText>[0],
  dayCount: DayCount | undefined,
) =>
  `${leavesOfYearText(share)} ${ruleText(rule, [], dayCount !== undefined)} is cut down to ${ruleText({ ...rule, length }, [], dayCount !== undefined)}, rounded down to the nearest ${dayCount ? "whole" : "half"} day.`;

/** One of a Worker's Leave years, and what says which of it they're employed. */
export interface EmployedYear {
  calendar: WorkingCalendar;
  bounds: LeaveYearBounds;
  cutFrom?: CutFrom | undefined;
  employed: RuleEmployment;
  /**
   * Which days a Type in calendar days counts, by which its Blocks and its
   * rules' days and weeks are measured: none for one in Working days or
   * hours, measured in Working days.
   */
  dayCount: DayCount | undefined;
}

/**
 * What Requirements are judged by in one Leave year, on `today`: `pieces`
 * is one Type's Standing Time off.
 */
export interface Judging extends EmployedYear {
  rules: readonly SchedulingRule[];
  pieces: readonly TimeOffSpan[];
  today: string;
}

/**
 * A Requirement's length in a Leave year, cut down from the rule's
 * (`cutDownFrom`) where the Worker is employed for only part of it, with
 * the sentence that says why (`madeUp`).
 */
export interface AppliedLength {
  length: RuleLength;
  cutDownFrom?: RuleLength;
  madeUp?: string;
}

/**
 * The part of the Leave year `bounds` the Worker is employed, its first
 * and last days, and how a Requirement's length is cut down to it: to its
 * share of the year's days, or of the twelve months `cutFrom`, rounded down
 * to the half day, a week as many days as the Worker works one on the first
 * day, with why. A Block's is then in days; a total's in weeks is still in
 * weeks, that many days as their share of one on the first day, as each of
 * its days counts as its own share. By a `dayCount`, it's rounded down to
 * the whole day, calendar days having no halves. None where they're employed
 * on no day of it.
 */
export function employedPartOf({
  calendar,
  bounds,
  cutFrom,
  employed,
  dayCount,
}: EmployedYear) {
  const { day: from, reason } = employedFrom(
    employed.startDate,
    employed.waitingPeriod,
    { bounds, cutFrom },
  );
  const to =
    employed.leavingDate !== null && employed.leavingDate < bounds.end
      ? employed.leavingDate
      : bounds.end;
  if (from > to) return undefined;
  const wholeYear = cutFrom ?? bounds;
  const daysEmployed = dayNumber(to) - dayNumber(from) + 1;
  const of = dayNumber(wholeYear.end) - dayNumber(wholeYear.start) + 1;
  const share = daysEmployed / of;
  return {
    from,
    to,
    lengthOf: (rule: Requirement): AppliedLength => {
      if (share >= 1) return { length: rule.length };
      const aWeek = daysAWeekOn(calendar, from, dayCount);
      const whole = inDays(rule.length, aWeek);
      const parts = dayCount ? 1 : 2;
      const days = Math.floor(whole * parts * share + epsilon) / parts;
      const length: RuleLength =
        isTotal(rule) && rule.length.unit === "weeks"
          ? { amount: days / aWeek, unit: "weeks" }
          : { amount: days, unit: "days" };
      return {
        length,
        cutDownFrom: rule.length,
        madeUp: cutDownText(
          rule,
          length,
          {
            from: reason && { day: from, reason },
            to: to < bounds.end ? to : undefined,
            days: daysEmployed,
            of,
          },
          dayCount,
        ),
      };
    },
  };
}
