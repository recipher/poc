import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";

import {
  isCounted,
  mostDayOfMonth,
  monthPlacements,
  payDateRuleKinds,
  payFrequencies,
  payFrequencyNames,
  payPeriodDays,
  weekdayPlacements,
  weekdays,
  type PayFrequency,
} from "./pay-groups";

/** The most characters a Pay group's name holds, once trimmed. */
export const mostPayGroupNameCharacters = 100;

/**
 * What the Pay group form says is wrong with a field. The server's schema
 * says the same.
 */
export const payGroupMessages = {
  name: "Enter a name",
  shorterName: `Keep the name to ${mostPayGroupNameCharacters} characters or fewer`,
  frequency: "Choose a pay frequency",
  periodStart: "Choose the date a pay period starts",
  ruleKind: "Choose a pay date rule",
  dayOfMonthMonthlyOnly: "A day of the month is for monthly pay groups only",
  weekday: "Choose a weekday",
  weekdayPlacement: "Choose which one",
  day: `Enter a day of the month from 1 to ${mostDayOfMonth}`,
  month: "Choose which month",
} as const;

/**
 * Why a Pay group's name is refused: `holder`, another of the Legal Entity
 * `legalName`'s Pay groups, has it, ignoring case.
 */
export function payGroupNameTaken(
  legalName: string,
  holder: { name: string; archived: boolean },
) {
  return `${legalName} already has a pay group called ${holder.name}${holder.archived ? " (archived)" : ""}`;
}

/**
 * Why N days doesn't fit `frequency`: it runs from 1 to one Pay period's
 * length, so a Pay date falls in its own period or the next.
 */
export function daysMessage(frequency: PayFrequency) {
  return `Enter 1 to ${payPeriodDays[frequency]} days: no more than one ${payFrequencyNames[frequency].toLowerCase()} pay period`;
}

/**
 * The fields the Pay group form submits, in its order: its name, Pay
 * frequency, period start, Pay date rule, its kind then its parameters,
 * its Milestone set, and its own Payroll provider, last. Named apart from
 * a Legal Entity's, as Add a legal entity submits both.
 */
export const payGroupFields = [
  "payGroupName",
  "frequency",
  "periodStart",
  "ruleKind",
  "ruleDays",
  "ruleWeekday",
  "ruleWeekdayPlacement",
  "ruleDay",
  "ruleMonth",
  "milestoneSetId",
  "payGroupPayrollProviderId",
] as const;
export type PayGroupField = (typeof payGroupFields)[number];

/** `value` as one of `options`, or `undefined` if it isn't one. */
export function oneOf<T extends string>(
  options: readonly T[],
  value: string | undefined,
): T | undefined {
  return options.find((option) => option === value?.trim());
}

/**
 * `value`, trimmed, as a whole number from `least` (1 unless said) to
 * `most`, or `undefined` if it isn't one.
 */
export function wholeNumberUpTo(
  value: string | undefined,
  most: number,
  least = 1,
) {
  const trimmed = value?.trim() ?? "";
  if (!/^\d+$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return n >= least && n <= most ? n : undefined;
}

/** Whether `value` is a real date, as `2026-01-05`. */
function isIsoDate(value: string | undefined) {
  const trimmed = value?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const date = new Date(`${trimmed}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === trimmed
  );
}

/**
 * What's wrong with the Pay group form's input, in the browser, before it's
 * sent: the same as the server's `payGroupInput` says, which stays the
 * authority. A field another one makes meaningless, such as a period start
 * for a Monthly Pay group, is never wrong.
 */
export function checkPayGroup(
  values: Record<string, string>,
): FieldErrors<PayGroupField> {
  const errors: FieldErrors<PayGroupField> = {};
  const messages = payGroupMessages;
  const name = values.payGroupName?.trim() ?? "";
  if (!name) errors.payGroupName = messages.name;
  else if (name.length > mostPayGroupNameCharacters) {
    errors.payGroupName = messages.shorterName;
  }
  const frequency = oneOf(payFrequencies, values.frequency);
  if (!frequency) errors.frequency = messages.frequency;
  if (frequency && isCounted(frequency) && !isIsoDate(values.periodStart)) {
    errors.periodStart = messages.periodStart;
  }
  const kind = oneOf(payDateRuleKinds, values.ruleKind);
  switch (kind) {
    case undefined:
      errors.ruleKind = messages.ruleKind;
      break;
    case "days-before-end":
    case "days-after-end":
      if (
        frequency &&
        !wholeNumberUpTo(values.ruleDays, payPeriodDays[frequency])
      ) {
        errors.ruleDays = daysMessage(frequency);
      }
      break;
    case "weekday":
      if (!oneOf(weekdays, values.ruleWeekday)) {
        errors.ruleWeekday = messages.weekday;
      }
      if (!oneOf(weekdayPlacements, values.ruleWeekdayPlacement)) {
        errors.ruleWeekdayPlacement = messages.weekdayPlacement;
      }
      break;
    case "day-of-month":
      if (frequency && frequency !== "monthly") {
        errors.ruleKind = messages.dayOfMonthMonthlyOnly;
        break;
      }
      if (!wholeNumberUpTo(values.ruleDay, mostDayOfMonth)) {
        errors.ruleDay = messages.day;
      }
      if (!oneOf(monthPlacements, values.ruleMonth)) {
        errors.ruleMonth = messages.month;
      }
      break;
  }
  return errors;
}
