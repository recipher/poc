/**
 * Where a Type's Waiting period doesn't match the months after the Start
 * date a Policy starts the Leave year (ADR 0104). The one place that says
 * whether it does, for every page an Administrator sets either on. Pure and
 * client-safe.
 */
import { type PolicyLayer, resolveLeaveYear } from "./effective-policy.ts";
import { previewedTypesIn } from "./leave-year-preview.ts";
import {
  givesFirstYearByMonth,
  givesWholeFirstYear,
  type PerLeaveYear,
  type Type,
  waitingPeriodIn,
  waitingPeriodLengthText,
} from "./policies.ts";
import { type LeaveYear } from "./leave-year-setting.ts";
import { monthsText } from "./days.ts";

/** What of how a Type counts decides the note. */
export type Waits = Pick<
  PerLeaveYear,
  | "allowance"
  | "steps"
  | "waitingPeriod"
  | "wholeFirstYear"
  | "firstYearByMonth"
  | "accrual"
>;

/** The days in a month on average, which weeks and days are measured by. */
const averageMonth = 365.25 / 12;

/**
 * What the Type `typeName`, counted by `counting`, gives a Worker around the
 * first full Leave year where `leaveYear` starts it some months after the
 * Start date and its Waiting period doesn't end then: none, a shorter one, a
 * longer one, or one as long that's credited once it's over. A note, never a
 * refusal. Nothing where they match, the Leave year starts on the Start date
 * or a fixed day, or the Type gives nothing. The part year before it gives a
 * share, or the whole Allowance or an amount by the month where joiners get that.
 *
 * Weeks and days are measured by the average month, as how many days the
 * months come to depends on the Start date: they never match exactly.
 */
export function waitingPeriodNoteOf(
  typeName: string,
  leaveYear: LeaveYear,
  counting: Waits,
): string | undefined {
  const { allowance, steps, waitingPeriod: setting } = counting;
  if (leaveYear.from !== "startDate" || leaveYear.months === 0) return;
  if (allowance === 0 && !steps) return;
  const { months } = leaveYear;
  const waitingPeriod = waitingPeriodIn(setting);
  // Their first, part Leave year: only a Waiting period that earns nothing
  // still cuts one given whole.
  const whole =
    givesWholeFirstYear(counting) &&
    waitingPeriod?.variant !== "nothingUntilEnd";
  const byMonth = givesFirstYearByMonth(counting) !== undefined;
  const partYear = whole
    ? "the whole Allowance"
    : byMonth
      ? "an amount for each full month"
      : "a share of it";
  const given = byMonth ? "amount" : "share";
  if (!waitingPeriod) {
    return `${typeName} has no Waiting period, so a Worker has ${partYear} for their first ${
      months === 1 ? "month" : monthsText(months)
    }, and a full Allowance after that.`;
  }
  const { length, unit, variant } = waitingPeriod;
  const inMonths = unit === "months";
  const credited = variant === "creditedAtEnd";
  const longerBy = inMonths
    ? length - months
    : length * (unit === "weeks" ? 7 : 1) - months * averageMonth;
  if (longerBy === 0) {
    return credited
      ? `${typeName} is earned during its Waiting period, so a Worker gets ${whole ? "a whole one for the part year" : `that ${given}`} on top of the full Allowance when the Leave year starts. To give only the full Allowance, choose “Nothing is earned until it ends”.`
      : undefined;
  }
  const differs = `${typeName}’s Waiting period is ${waitingPeriodLengthText(waitingPeriod)}, but the first full Leave year starts after ${
    inMonths ? months : monthsText(months)
  }.`;
  if (longerBy < 0) return `${differs} A Worker has ${partYear} in between.`;
  return `${differs} A Worker waits ${inMonths ? `${monthsText(longerBy)} ` : ""}into that year, and ${
    credited
      ? `has the ${whole ? "whole Allowance" : given} for it once the Waiting period is over`
      : `loses the ${given} for it`
  }.`;
}

/** A Type's note, with its id. */
export interface WaitingPeriodNote {
  typeId: string;
  text: string;
}

/**
 * The note (`waitingPeriodNoteOf`) of each of `types` that `stack` counts per
 * Leave year and that has one, in their order, by the Leave year it starts.
 */
export function waitingPeriodNotesIn(
  stack: readonly PolicyLayer[],
  types: readonly Type[],
): WaitingPeriodNote[] {
  return waitingPeriodNotesOf(
    previewedTypesIn(stack, types),
    resolveLeaveYear(stack).leaveYear,
  );
}

/** As `waitingPeriodNotesIn`, of Types already resolved, by `leaveYear`. */
export const waitingPeriodNotesOf = (
  types: readonly { id: string; name: string; counting: Waits }[],
  leaveYear: LeaveYear,
): WaitingPeriodNote[] =>
  types.flatMap(({ id, name, counting }) => {
    const text = waitingPeriodNoteOf(name, leaveYear, counting);
    return text === undefined ? [] : [{ typeId: id, text }];
  });
