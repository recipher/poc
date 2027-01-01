/**
 * How a Type's Steps (ADR 0105) read, on a Policy's page, in its History
 * and on a Balance card. Pure and client-safe.
 */
import { formatDate } from "@poc/ui/lib/date";

import {
  allowanceText,
  amountText,
  entrySummary,
  type PolicyEntry,
  figureText,
  type LeaveYearUnit,
  type TypeSettings,
} from "./policies.ts";
import { monthsText } from "./days.ts";
import type { ServiceBehind, Step, Steps, StepsCountFrom } from "./steps.ts";
import type { Unit } from "./unit-facts.ts";

/** A Length of service in whole `months`: "1 year 6 months", "6 months", "5 years". */
export function serviceText(months: number) {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const yearsText = `${years} ${years === 1 ? "year" : "years"}`;
  if (years === 0) return monthsText(rest);
  return rest === 0 ? yearsText : `${yearsText} ${monthsText(rest)}`;
}

/** A Step as the Steps row says it: "1 year 6 months · 11 days". */
export const stepText = ({ months, allowance }: Step, unit: LeaveYearUnit) =>
  `${serviceText(months)} · ${amountText(allowance, unit)}`;

/** Which Leave year a Type's Steps count for, as their row says it. */
export const countsFromText: Record<StepsCountFrom, string> = {
  reachedIn: "Counts for the Leave year it’s reached in",
  next: "Counts from the next Leave year",
};

/**
 * A Type's Steps in a line, in order of service, and which Leave year they
 * count for, or "None".
 */
export const stepsText = (steps: Steps | undefined, unit: LeaveYearUnit) =>
  steps
    ? `${steps.list.map((step) => stepText(step, unit)).join("; ")}. ${countsFromText[steps.countFrom]}`
    : "None";

/**
 * A Type's Allowance as `allowanceText` says it, but with its Steps in full
 * and which Leave year they count for: "10 days, then 11 at 1 year 6
 * months, 12 at 2 years 6 months (each counts for the Leave year it’s
 * reached in)".
 */
export function allowanceInFullText(settings: Pick<TypeSettings, "counting">) {
  const { counting } = settings;
  if (counting.per !== "leaveYear" || !counting.steps) {
    return allowanceText(settings);
  }
  const { allowance, steps, unit = "days" } = counting;
  const figure = (amount: number) => figureText(amount, unit);
  const each = steps.list.map(
    (step) => `${figure(step.allowance)} at ${serviceText(step.months)}`,
  );
  return `${amountText(allowance, unit)}, then ${each.join(", ")} (${
    steps.countFrom === "next"
      ? "each counts from the next Leave year"
      : "each counts for the Leave year it’s reached in"
  })`;
}

/** The hint under a Type's Allowance per Leave year, in `unit`, with `steps`. */
export function allowanceHintText(steps: Steps | undefined, unit: Unit) {
  const inHalves = "Days a Leave year, in half days; 0 for none";
  const amount = {
    days: inHalves,
    hours: "Hours and minutes a Leave year; 0 for none",
    // Said for a moment while the dialog turns to a unit it may be in.
    weeks: inHalves,
    calendarDays: "Whole calendar days a Leave year; 0 for none",
  }[unit];
  const count = steps?.list.length ?? 0;
  return `${amount}. ${
    count === 0
      ? "To have it grow with Length of service, use the Steps row."
      : count === 1
        ? "It rises by 1 Step, set in its own row."
        : `It rises by ${count} Steps, set in their own row.`
  }`;
}

/** "1 year’s service", "2 years 6 months’ service". */
export function serviceOfText(months: number) {
  const length = serviceText(months);
  return `${length}${length.endsWith("s") ? "’" : "’s"} service`;
}

/**
 * A Balance card's line where its Type has Steps, in two parts: the
 * `allowance`, in `unit`, with the Length of service behind it, "12 days at 2
 * years 6 months’ service" or "10 days before 6 months’ service", and the
 * next Step if there is one, "14 days from 15 Jul 2027", by the first day of
 * the Leave year it counts for.
 */
export function serviceLineOf(
  service: ServiceBehind,
  allowance: number,
  unit: LeaveYearUnit,
) {
  const { next } = service;
  return {
    now: `${amountText(allowance, unit)} ${
      service.step
        ? `at ${serviceOfText(service.step.months)}`
        : `before ${serviceOfText(service.firstStep)}`
    }`,
    next:
      next &&
      `${amountText(next.allowance, unit)} from ${formatDate(next.countsFrom)}`,
  };
}

/**
 * Why the Allowance of the Leave year from `yearStart` is what it is, on
 * `today`, to the Worker or `forApprover`: "Your Allowance is 36 days
 * because you reach 25 years’ service on 1 Mar 2027, and it counts for the
 * whole of this Leave year."
 */
export function serviceReasonText({
  service,
  allowance,
  unit,
  yearStart,
  today,
  forApprover,
}: {
  service: ServiceBehind;
  allowance: number;
  unit: LeaveYearUnit;
  yearStart: string;
  today: string;
  forApprover: boolean;
}) {
  const they = forApprover ? "they" : "you";
  const is = `${forApprover ? "Their" : "Your"} Allowance is ${amountText(allowance, unit)} because ${they}`;
  if (!service.step) {
    const { firstStep, measuredOn } = service;
    return `${is} ${measuredOn > today ? "won’t have" : "hadn’t"} reached ${serviceOfText(firstStep)} by ${formatDate(measuredOn)}.`;
  }
  const { months, reachedOn } = service.step;
  return `${is} ${reachedOn > today ? "reach" : "reached"} ${serviceOfText(months)} on ${formatDate(reachedOn)}${
    // Reached partway through it.
    reachedOn > yearStart
      ? ", and it counts for the whole of this Leave year"
      : ""
  }.`;
}

/** The next Step, if one is to come: "The next Step gives 14 days from 15 Jul 2027." */
export const nextStepText = (
  { next }: ServiceBehind,
  unit: LeaveYearUnit,
): string | undefined =>
  next &&
  `The next Step gives ${amountText(next.allowance, unit)} from ${formatDate(next.countsFrom)}.`;

/**
 * Where the Length of service in `serviceReasonText` counts from, for a
 * Worker with a Service date: nothing for one whose counts from their Start
 * date.
 */
export const serviceDateText = ({ serviceDate }: ServiceBehind) =>
  serviceDate &&
  `Service counts from ${formatDate(serviceDate)}, before the Start date.`;

/**
 * Whether what a Policy says of a Type and what the layers above come to
 * read the same, Steps in full. Never with Scheduling rules, which a
 * summary only counts.
 */
export const saysTheSame = (
  entry: PolicyEntry,
  above: TypeSettings | undefined,
  typeName: (typeId: string) => string | undefined,
) =>
  entry !== "withdrawn" &&
  above !== undefined &&
  !hasRules(entry) &&
  !hasRules(above) &&
  entrySummary(entry, typeName, allowanceInFullText) ===
    entrySummary(above, typeName, allowanceInFullText);

const hasRules = ({ counting }: TypeSettings) =>
  counting.per === "leaveYear" && (counting.schedulingRules ?? []).length > 0;
