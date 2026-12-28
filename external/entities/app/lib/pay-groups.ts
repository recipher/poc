import { formatDate } from "@poc/ui/lib/date";

/**
 * The Pay frequencies, how often a Cycle is paid, in the order the screens
 * offer them, shortest first. Monthly and Semi-monthly Pay periods follow
 * the calendar; the others are counted from the Cycle's Period start
 * (ADR 0090).
 */
export const payFrequencies = [
  "weekly",
  "fortnightly",
  "four-weekly",
  "semi-monthly",
  "monthly",
  "quarterly",
  "half-yearly",
  "annually",
] as const;
export type PayFrequency = (typeof payFrequencies)[number];

/** The Pay frequencies counted from a period start, which only they have. */
export const countedFrequencies = [
  "weekly",
  "fortnightly",
  "four-weekly",
  "quarterly",
  "half-yearly",
  "annually",
] as const satisfies readonly PayFrequency[];
export type CountedFrequency = (typeof countedFrequencies)[number];

/** Whether `frequency` is counted from a period start. */
export function isCounted(
  frequency: PayFrequency,
): frequency is CountedFrequency {
  return (countedFrequencies as readonly PayFrequency[]).includes(frequency);
}

/**
 * The Pay frequencies counted in whole months from a Period start on the
 * 1st of a month, each with its periods' length in months (ADR 0090).
 */
export const periodMonths = {
  quarterly: 3,
  "half-yearly": 6,
  annually: 12,
} as const satisfies Partial<Record<CountedFrequency, number>>;
export type MonthlyCountedFrequency = keyof typeof periodMonths;

/** Whether `frequency` is counted in whole months, from the 1st of a month. */
export function isCountedInMonths(
  frequency: PayFrequency,
): frequency is MonthlyCountedFrequency {
  return Object.hasOwn(periodMonths, frequency);
}

/** The Pay frequencies a day-of-the-month rule is for: a period of whole months. */
export function takesDayOfMonth(frequency: PayFrequency) {
  return frequency === "monthly" || isCountedInMonths(frequency);
}

/** Whether `iso`, an ISO date, is the 1st of a month. */
export const isFirstOfMonth = (iso: string) => iso.endsWith("-01");

/**
 * One Pay period's length in days, at most, for each Pay frequency: the
 * most days a Pay date may fall before or after its period ends, and a
 * Milestone from its neighbour.
 */
export const payPeriodDays = {
  weekly: 7,
  fortnightly: 14,
  "four-weekly": 28,
  "semi-monthly": 15,
  monthly: 31,
  quarterly: 92,
  "half-yearly": 184,
  annually: 366,
} as const satisfies Record<PayFrequency, number>;

/** Each Pay frequency's name, as the screens show it. */
export const payFrequencyNames = {
  weekly: "Weekly",
  fortnightly: "Fortnightly",
  "four-weekly": "Four-weekly",
  "semi-monthly": "Semi-monthly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  "half-yearly": "Half-yearly",
  annually: "Annually",
} as const satisfies Record<PayFrequency, string>;

/**
 * Each Pay frequency's Pay period in a sentence: "no more than one
 * annual pay period".
 */
export const payPeriodAdjectives = {
  weekly: "weekly",
  fortnightly: "fortnightly",
  "four-weekly": "four-weekly",
  "semi-monthly": "semi-monthly",
  monthly: "monthly",
  quarterly: "quarterly",
  "half-yearly": "half-yearly",
  annually: "annual",
} as const satisfies Record<PayFrequency, string>;

/** The kinds of Pay date rule, each relative to the Pay period. */
export const payDateRuleKinds = [
  "last-day",
  "days-before-end",
  "days-after-end",
  "weekday",
  "day-of-month",
] as const;
export type PayDateRuleKind = (typeof payDateRuleKinds)[number];

/** The days of the week a weekday rule names, Monday first. */
export const weekdays = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;
export type Weekday = (typeof weekdays)[number];

/**
 * Where a weekday rule's day falls: the last of its weekday in the period,
 * or the first after the period ends.
 */
export const weekdayPlacements = ["last-of-period", "first-after-end"] as const;
export type WeekdayPlacement = (typeof weekdayPlacements)[number];

/**
 * Which month a day-of-the-month rule's day is in: the period's last, or
 * the one after it.
 */
export const monthPlacements = ["period-month", "following-month"] as const;
export type MonthPlacement = (typeof monthPlacements)[number];

/** The most a day-of-the-month rule's day may be: past a short month's end, its last day. */
export const mostDayOfMonth = 31;

/**
 * A Pay date rule: when, relative to its Pay period, a Pay group is paid.
 * `days` runs from 1 to one Pay period's length for its frequency
 * (`payPeriodDays`), and `day` from 1 to 31. `day-of-month` falls in the
 * period's last month or the month after.
 */
export type PayDateRule =
  | { kind: "last-day" }
  | { kind: "days-before-end"; days: number }
  | { kind: "days-after-end"; days: number }
  | { kind: "weekday"; weekday: Weekday; placement: WeekdayPlacement }
  | { kind: "day-of-month"; day: number; month: MonthPlacement };

/**
 * What a Pay group stores of its Pay dates: their structure, never the
 * dates (ADR 0049). Its Pay frequency, its period start, an ISO date
 * (`2026-01-05`) for a counted frequency and `null` for the others, and its
 * Pay date rule.
 */
export interface PayDateStructure {
  frequency: PayFrequency;
  periodStart: string | null;
  rule: PayDateRule;
}

/**
 * What a Pay group's Schedules make of its Edit form (ADR 0060): whether
 * its Pay frequency and Period start are `fixed`, as it has a Live or
 * Superseded Schedule, and how many `drafts` changing them would discard.
 */
export interface PayGroupStructure {
  fixed: boolean;
  drafts: number;
}

/** Beneath a Pay frequency and Period start that Live Schedules fix. */
export const fixedHint = "Fixed: this pay group has live schedules";

/**
 * A Pay group as the pages show one: no audit columns. It belongs to the
 * Legal Entity `legalEntityId` for good. `payrollProviderId` is its own
 * Payroll provider, or `null` when it follows its Legal Entity's (ADR
 * 0050): read its provider with `effectivePayrollProviderId`, never from
 * this alone. `milestoneSetId` is its own Milestone set, likewise.
 */
export interface PayGroup extends PayDateStructure {
  id: string;
  legalEntityId: string;
  name: string;
  payrollProviderId: string | null;
  /**
   * Its own Milestone set, or `null` when it follows its Pay frequency and
   * its Legal Entity's kind's default: read its set with
   * `findEffectiveMilestoneSet`, never from this alone.
   */
  milestoneSetId: string | null;
  archived: boolean;
}

/**
 * How a Pay group's Changes record that it follows its Legal Entity's
 * Payroll provider, in place of a Payroll provider's id: shown as "Same as
 * legal entity".
 */
export const followsLegalEntity = "legal-entity" as const;

/**
 * The Payroll provider that runs a Pay group (ADR 0050): its own, if it
 * names one, else its Legal Entity's, `null` if neither has one. The one
 * place a Pay group's provider is worked out, but for its twin in SQL,
 * `payGroupRunBy`, by which Payroll provider members' lists are filtered:
 * Used by, and anything else reading it, asks this, never the Pay group's
 * own column alone.
 */
export function effectivePayrollProviderId(
  payGroup: Pick<PayGroup, "payrollProviderId">,
  legalEntityPayrollProviderId: string | null,
): string | null {
  return payGroup.payrollProviderId ?? legalEntityPayrollProviderId;
}

/** `1` as `1st`, `22` as `22nd`, `13` as `13th`. */
function ordinal(n: number) {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th");
  return `${n}${suffix}`;
}

/** `friday` as `Friday`. */
const weekdayName = (weekday: Weekday) =>
  weekday[0]!.toUpperCase() + weekday.slice(1);

/** `n` days, `1 day` for one. */
const daysOf = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

const shortWeekday = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  timeZone: "UTC",
});

/** `2026-01-05` as `Mon 5 Jan 2026`. */
export function formatWeekdayDate(iso: string) {
  return `${shortWeekday.format(new Date(`${iso}T00:00:00Z`))} ${formatDate(iso)}`;
}

/** A Pay date rule in words: `on the last day of the period`. */
export function payDateRuleInWords(rule: PayDateRule) {
  switch (rule.kind) {
    case "last-day":
      return "on the last day of the period";
    case "days-before-end":
      return `${daysOf(rule.days)} before the period ends`;
    case "days-after-end":
      return `${daysOf(rule.days)} after the period ends`;
    case "weekday":
      return rule.placement === "last-of-period"
        ? `on the last ${weekdayName(rule.weekday)} of the period`
        : `on the first ${weekdayName(rule.weekday)} after the period ends`;
    case "day-of-month":
      return rule.month === "period-month"
        ? `on the ${ordinal(rule.day)} of the month`
        : `on the ${ordinal(rule.day)} of the following month`;
  }
}

/**
 * A Pay group's Pay frequency, its period start for a counted one, and its
 * Pay date rule, in words, as the Pay groups tab, the header and the
 * Changes show them: `Fortnightly from Mon 5 Jan 2026 · paid on the last
 * Friday of the period`.
 */
export function payDateStructureInWords({
  frequency,
  periodStart,
  rule,
}: PayDateStructure) {
  const from =
    periodStart === null ? "" : ` from ${formatWeekdayDate(periodStart)}`;
  return `${payFrequencyNames[frequency]}${from} · paid ${payDateRuleInWords(rule)}`;
}

/** The id of a Pay group's row on the Pay groups tab, which links to it go to. */
export function payGroupAnchor(id: string) {
  return `pay-group-${id}`;
}
