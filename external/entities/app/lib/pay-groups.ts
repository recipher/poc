import { formatDate } from "@poc/ui/lib/date";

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

export const countedFrequencies = [
  "weekly",
  "fortnightly",
  "four-weekly",
  "quarterly",
  "half-yearly",
  "annually",
] as const satisfies readonly PayFrequency[];
export type CountedFrequency = (typeof countedFrequencies)[number];

export function isCounted(
  frequency: PayFrequency,
): frequency is CountedFrequency {
  return (countedFrequencies as readonly PayFrequency[]).includes(frequency);
}

export const periodMonths = {
  quarterly: 3,
  "half-yearly": 6,
  annually: 12,
} as const satisfies Partial<Record<CountedFrequency, number>>;
export type MonthlyCountedFrequency = keyof typeof periodMonths;

export function isCountedInMonths(
  frequency: PayFrequency,
): frequency is MonthlyCountedFrequency {
  return Object.hasOwn(periodMonths, frequency);
}

export function takesDayOfMonth(frequency: PayFrequency) {
  return frequency === "monthly" || isCountedInMonths(frequency);
}

export const isFirstOfMonth = (iso: string) => iso.endsWith("-01");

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

export const payDateRuleKinds = [
  "last-day",
  "days-before-end",
  "days-after-end",
  "weekday",
  "day-of-month",
] as const;
export type PayDateRuleKind = (typeof payDateRuleKinds)[number];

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

export const weekdayPlacements = ["last-of-period", "first-after-end"] as const;
export type WeekdayPlacement = (typeof weekdayPlacements)[number];

export const monthPlacements = ["period-month", "following-month"] as const;
export type MonthPlacement = (typeof monthPlacements)[number];

export const mostDayOfMonth = 31;

export type PayDateRule =
  | { kind: "last-day" }
  | { kind: "days-before-end"; days: number }
  | { kind: "days-after-end"; days: number }
  | { kind: "weekday"; weekday: Weekday; placement: WeekdayPlacement }
  | { kind: "day-of-month"; day: number; month: MonthPlacement };

export interface PayDateStructure {
  frequency: PayFrequency;
  periodStart: string | null;
  rule: PayDateRule;
}

export interface PayGroupStructure {
  fixed: boolean;
  drafts: number;
}

export const fixedHint = "Fixed: this Pay group has Live Schedules";

export interface PayGroup extends PayDateStructure {
  id: string;
  legalEntityId: string;
  name: string;
  payrollProviderId: string | null;
  milestoneSetId: string | null;
  archived: boolean;
}

export const followsLegalEntity = "legal-entity" as const;

/**
 * The Payroll provider that runs a Pay group (ADR 0050): its own, if it
 * names one, else its Legal Entity's, `null` if neither has one. The one
 * place a Pay group's provider is worked out, but for its twin in SQL,
 * `effectiveId` in `payroll-provider-use.server.ts`:
 * Used by, and anything else reading it, asks this, never the Pay group's
 * own column alone.
 */
export function effectivePayrollProviderId(
  payGroup: Pick<PayGroup, "payrollProviderId">,
  legalEntityPayrollProviderId: string | null,
): string | null {
  return payGroup.payrollProviderId ?? legalEntityPayrollProviderId;
}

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
