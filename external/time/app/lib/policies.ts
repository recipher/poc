/**
 * Types and Policies as the pages and the data share them (ADR 0070): the
 * Families, a Type's settings in a Policy, a Leave year's start, and how
 * each is worded. Client-safe: no server code.
 */
import { countryName, isCountry } from "@poc/ui/lib/countries";

import { caseCountText, casesValues, occasionAmountValues } from "./cases.ts";
import { shortDayText } from "./days.ts";
import {
  blocksText,
  type Deadline,
  deadlineAndBlocksText,
  lengthText,
} from "./deadlines.ts";
import type { SchedulingRule } from "./scheduling.ts";

/** The longest a Standard day may be, in minutes: 24h. */
export const mostStandardDay = 24 * 60;

/** Whether `minutes` may be a Standard day: whole, more than 0, at most 24h. */
export const isStandardDay = (minutes: number) =>
  Number.isInteger(minutes) && minutes > 0 && minutes <= mostStandardDay;

/**
 * What a Policy takes as full-time (ADR 0086): days a week, 1 to 7, and
 * hours a week, in minutes, at most a whole day for each of them. A
 * Working pattern is measured against it to pro-rate an Allowance.
 */
export interface FullTimeWeek {
  days: number;
  minutes: number;
}

/**
 * Whether `days` and `minutes` may be a Full-time week: whole days from 1
 * to 7, and whole minutes more than 0, at most `days` × 24h.
 */
export const isFullTimeWeek = ({ days, minutes }: FullTimeWeek) =>
  Number.isInteger(days) &&
  days >= 1 &&
  days <= 7 &&
  Number.isInteger(minutes) &&
  minutes > 0 &&
  minutes <= days * mostStandardDay;

/** The two Families of time off, as `types.family` stores them. */
export const families = ["leave", "absence"] as const;

/** A Type's Family: Leave or Absence, for good. */
export type Family = (typeof families)[number];

/** Each Family's name, as the pages say it. */
export const familyNames = {
  leave: "Leave",
  absence: "Absence",
} as const satisfies Record<Family, string>;

/** Whether `value` is a Family. */
export const isFamily = (value: unknown): value is Family =>
  families.includes(value as Family);

/** A Type of time off. */
export interface Type {
  id: string;
  name: string;
  family: Family;
  archived: boolean;
}

/**
 * How far back a Type may be entered, as `policy_types.backdating` keeps
 * it: not at all, up to some days, or without limit.
 */
export type BackdatingKind = "none" | "days" | "unlimited";

/** How far back a Type may be entered: `none`, a number of days, or `unlimited`. */
export type Backdating = "none" | "unlimited" | number;

/**
 * A Type that protects another's unused days when its Leave year ends
 * (ADR 0085), and for how many months from the next Leave year's start
 * its Protected days last, 1 to 60, or `null`, for good.
 */
export interface Protector {
  typeId: string;
  expiryMonths: number | null;
}

/**
 * What a Type that counts per Leave year does with a Worker's Balance
 * when their Leave year ends: its Tiers (ADR 0088), each carrying up to
 * its cap for its months; whether a deficit carries over, or is written
 * off, whatever the caps; and the Types that protect its days beyond the
 * caps (ADR 0085), any of them but itself, none by default.
 */
export interface CarryOverRule {
  /**
   * One Tier, or two, the second lasting longer than the first, so
   * filled before it.
   */
  tiers: Tiers;
  deficitCarries: boolean;
  protectedBy: readonly Protector[];
}

/** A carry-over rule's Tiers (ADR 0088): one, or two. */
export type Tiers = readonly [Tier] | readonly [Tier, Tier];

/** Which of a carry-over rule's Tiers (ADR 0088), 1 first. */
export type TierNumber = 1 | 2;

/**
 * A Tier of a carry-over rule (ADR 0088): the most days that carry over
 * in it, in whole and half days from 0.5 (minutes in hours), `unlimited`,
 * everything left carrying, or `null`, nothing carrying and everything
 * left a Lapse; and for how many months into the next Leave year they
 * last, 1 to 60, or `null`, for good, only with a cap or no limit.
 */
export interface Tier {
  cap: Cap;
  expiryMonths: number | null;
}

/**
 * A Tier's cap: the most days (minutes in hours) it carries, `unlimited`
 * for no limit, or `null`, carrying nothing.
 */
export type Cap = number | typeof unlimited | null;

/** The cap of a Tier with no limit: everything left carries. */
export const unlimited = "unlimited";

/** The most `cap` carries, as a number: everything for no limit, 0 for none. */
export const capAmount = (cap: Cap): number =>
  cap === unlimited ? Infinity : (cap ?? 0);

/** A rule's Tiers: `first`, and `second` where there is one. */
export const tiersFrom = (first: Tier, second?: Tier): Tiers =>
  second ? [first, second] : [first];

/** `rule`'s second Tier, where it has two. */
export const secondTierOf = ({ tiers }: Pick<CarryOverRule, "tiers">) =>
  tiers.at(1);

/** `rule`'s Tiers, each with its cap made by `cap`. */
export const withCaps = (
  [first, second]: Tiers,
  cap: (tier: Tier) => Cap,
): Tiers =>
  tiersFrom(
    { ...first, cap: cap(first) },
    second && { ...second, cap: cap(second) },
  );

/** Whether `tier`'s days last longer than `other`'s, for good longest of all. */
export const lastsLonger = (tier: Tier, other: Tier) =>
  (tier.expiryMonths ?? Infinity) > (other.expiryMonths ?? Infinity);

/**
 * The Tiers of `rule` in the order what's left fills them (ADR 0088): the
 * longest-lasting first, each with its place in the rule, 1 first.
 */
export const fillingOrderOf = ({ tiers }: Pick<CarryOverRule, "tiers">) =>
  tiers
    .map((tier, index) => ({ ...tier, tier: (index + 1) as TierNumber }))
    .sort((a, b) => (lastsLonger(b, a) ? 1 : lastsLonger(a, b) ? -1 : 0));

/**
 * The rule of a Type that carries nothing, writes a deficit off and has
 * no Protected days, as the seeded Default Policy's Types that count per
 * Leave year have it.
 */
export const noCarryOver = {
  tiers: [{ cap: null, expiryMonths: null }],
  deficitCarries: false,
  protectedBy: [],
} as const satisfies CarryOverRule;

/**
 * The units a Type counts in (ADR 0086): days, each Working day costing 1
 * and a Half day 0.5; hours, each Working day costing its length and a
 * Half day half of it, amounts held in whole minutes; only for a Type
 * counted per Arrival or per Occasion, weeks, where every calendar day
 * counts and seven make a week (ADR 0084); or, only per Occasion, calendar
 * days, where every day counts one (ADR 0103).
 */
export const units = ["days", "hours", "weeks", "calendarDays"] as const;

/** The unit a Type counts in. */
export type Unit = (typeof units)[number];

/**
 * Whether every calendar day counts in `unit`, Working day or not: so it
 * has no Half days, is never pro-rated, no Recount touches it, and it's
 * never added to Working days.
 */
export const countsEveryDay = (
  unit: Unit | null | undefined,
): unit is "weeks" | "calendarDays" =>
  unit === "weeks" || unit === "calendarDays";

/** The units a Type that doesn't count per Arrival may count in. */
export const dayUnits = ["days", "hours"] as const;

/**
 * What the Type dialog sends as its unit to leave it to the layers above,
 * with the unit they come to as `inheritedUnit`, its amounts typed in it.
 */
export const inheritUnit = "inherit";

/** The unit a Type that doesn't count per Arrival counts in. */
export type DayUnit = (typeof dayUnits)[number];

/** The units a Type counted per Arrival may count in, weeks first. */
export const arrivalUnits = ["weeks", "days", "hours"] as const;

/** The unit a Type counted per Arrival counts in. */
export type ArrivalUnit = (typeof arrivalUnits)[number];

/** The units a Type counted per Occasion may count in. */
export const occasionUnits = [
  "days",
  "hours",
  "weeks",
  "calendarDays",
] as const;

/** The unit a Type counted per Occasion counts in, always its own. */
export type OccasionUnit = (typeof occasionUnits)[number];

/** What a Window's close after an Arrival's date is counted in. */
export const windowCloseUnits = ["weeks", "months", "years"] as const;

/** What a Window's close is counted in: weeks, months or years. */
export type WindowCloseUnit = (typeof windowCloseUnits)[number];

/** The most a Window may close after its Arrival's date, by its unit: 18 years. */
export const mostWindowClose = {
  weeks: 939,
  months: 216,
  years: 18,
} as const satisfies Record<WindowCloseUnit, number>;

/** The most weeks before its Arrival's date a Window may open. */
export const mostWindowOpensWeeks = 52;

/** The most Cases a Policy may list for a Type. */
export const mostCases = 50;
/** The most characters in a Case's name. */
export const mostCaseNameCharacters = 80;

/** The most Blocks a Policy may set as usual. */
export const mostBlocksLimit = 99;

/**
 * When Leave for an Arrival may be taken, as a Policy sets it: from
 * `opensWeeksBefore` weeks before the Arrival's date, 0 for the date
 * itself, to the day before `closes` after it.
 */
export interface WindowSetting {
  opensWeeksBefore: number;
  closes: { count: number; unit: WindowCloseUnit };
}

/**
 * A Type's per-Arrival setting (ADR 0083): its unit; its Allowance for one
 * Arrival, in whole weeks, whole and half Working days or whole minutes,
 * 0 allowed, or
 * `null`, no limit but the Window; another for two or more children, or
 * `null`, the same; its Window; and the most Blocks it's usually taken
 * in, or `null`, any number. An Arrival stores it whole for each Type.
 */
export interface ArrivalSetting {
  unit: ArrivalUnit;
  allowance: number | null;
  allowanceForSeveral: number | null;
  window: WindowSetting;
  mostBlocks: number | null;
}

/**
 * What a Type counted per Occasion gives for one (ADR 0103): its
 * Allowance, in whole and half Working days, whole weeks, whole calendar
 * days or whole minutes,
 * 0 allowed, or `null` for no fixed amount, so no Balance; its Deadline, or
 * `null` for none; and the most Blocks it's usually taken in, or `null`,
 * any number. Neither of those refuses anything.
 */
export interface OccasionAmount {
  allowance: number | null;
  deadline: Deadline | null;
  mostBlocks: number | null;
}

/**
 * A Type's per-Occasion setting (ADR 0103): its unit, whether its
 * Allowances are pro-rated by a Working pattern, never in weeks or calendar
 * days, where every day counts, and what it gives for each Occasion: one
 * amount, or a list of Cases each with its own.
 */
export interface OccasionSetting {
  unit: OccasionUnit;
  proRate: boolean;
  gives: OccasionAmount | OccasionCases;
}

/**
 * What `policy_types.occasion_gives` says a Type gives for an Occasion: one
 * with Cases says nothing there, but `occasion_by_case`.
 */
export type OccasionGives = "amount" | "noFixedAmount";

/** What a Rolling period's length is counted in, months first. */
export const rollingLengthUnits = ["months", "weeks"] as const;

/** What a Rolling period's length is counted in: months or weeks. */
export type RollingLengthUnit = (typeof rollingLengthUnits)[number];

/** The longest a Rolling period may be, by its unit. */
export const mostRollingLength = {
  months: 12,
  weeks: 52,
} as const satisfies Record<RollingLengthUnit, number>;

/** Which way a Rolling period runs: only back from each day taken yet. */
export const rollingRuns = ["backward"] as const;

/** Which way a Rolling period runs. */
export type RollingRuns = (typeof rollingRuns)[number];

/**
 * What `policy_types.rolling_runs` may hold: `forward` too, from the first
 * day taken, which no server writes yet and this one reads as a Type that
 * doesn't count.
 */
export type StoredRollingRuns = RollingRuns | "forward";

/**
 * A Type's per-Rolling-period setting (ADR 0103): its unit, or missing to
 * leave it to the layers above; its Allowance in any one period, in whole
 * and half Working days or whole minutes, 0 allowed; how long a period is
 * and which way it runs; and whether the Allowance is pro-rated by a
 * Working pattern, up as well as down.
 */
export interface RollingSetting {
  unit?: DayUnit;
  allowance: number;
  length: { count: number; unit: RollingLengthUnit };
  runs: RollingRuns;
  proRate: boolean;
}

/** When the Allowance is earned in a Leave year (ADR 0097). */
export const accrualChoices = ["upfront", "monthly"] as const;
export type Accrual = (typeof accrualChoices)[number];

/** What a Waiting period's length is counted in. */
export const waitingPeriodUnits = ["months", "weeks", "days"] as const;
export type WaitingPeriodUnit = (typeof waitingPeriodUnits)[number];

/**
 * Whether nothing is earned until a Waiting period ends (i), or it's
 * earned from the Start date and credited once it's over (ii) (ADR 0097).
 */
export const waitingPeriodVariants = [
  "nothingUntilEnd",
  "creditedAtEnd",
] as const;
export type WaitingPeriodVariant = (typeof waitingPeriodVariants)[number];

/** A Waiting period from the Start date, a whole number of its unit, at least 1. */
export interface WaitingPeriod {
  length: number;
  unit: WaitingPeriodUnit;
  variant: WaitingPeriodVariant;
}

/** A Waiting period as a Policy sets it: one, or none over the layer above. */
export type WaitingPeriodSetting = WaitingPeriod | "none";

/** A Waiting period as a Policy sets it, `null` where it has none. */
export const waitingPeriodIn = (
  setting: WaitingPeriodSetting | null | undefined,
): WaitingPeriod | null => (setting && setting !== "none" ? setting : null);

/** How long a Waiting period lasts: "6 months", "1 week". */
export const waitingPeriodLengthText = ({ length, unit }: WaitingPeriod) =>
  `${length} ${length === 1 ? unit.slice(0, -1) : unit}`;

/**
 * A Waiting period as a Policy's cell and Changes say it: "a Waiting
 * period of 6 months, credited once it’s over", or "no Waiting period".
 */
export function waitingPeriodText(setting: WaitingPeriodSetting) {
  if (setting === "none") return "no Waiting period";
  const { variant } = setting;
  return `a Waiting period of ${waitingPeriodLengthText(setting)}, ${
    variant === "creditedAtEnd"
      ? "credited once it’s over"
      : "nothing earned until it ends"
  }`;
}

/** The longest Waiting period a Policy may set, in each unit. */
export const mostWaitingPeriod: Record<WaitingPeriodUnit, number> = {
  months: 24,
  weeks: 104,
  days: 730,
};

/** What a Waiting period's length in `unit` may be, as its field says. */
export const waitingPeriodLengthMessage = (unit: WaitingPeriodUnit) =>
  `Give a Waiting period of 1 to ${mostWaitingPeriod[unit]} ${unit}`;

/**
 * How a Type counts against an Entitlement, as a Policy sets it: not at
 * all; per Leave year, with an Allowance a Leave year, 0 allowed, and a
 * carry-over rule; per Rolling period or per Occasion, by its setting for
 * either; or per Arrival, by its per-Arrival setting. Only a Type that counts per Leave
 * year has a carry-over rule. A Type counted neither per Occasion nor per
 * Arrival has a `unit`, or leaves it to the layers above, days where they
 * set none (`resolveType`): missing, or for one that doesn't count `null`. The Allowance and cap are in whole and half days, or whole
 * minutes in hours.
 * One that counts per Leave year is pro-rated by a Worker's Working
 * patterns (`proRate`) unless it says `false`; `null` or missing leaves it
 * to the layer above, and pro-rates where none says.
 */
export type Counting =
  | { per: "none"; unit?: DayUnit | null }
  | {
      per: "leaveYear";
      unit?: DayUnit;
      allowance: number;
      carryOver: CarryOverRule;
      proRate?: boolean | null;
      /** Missing or null inherits the layer above, upfront where none says. */
      accrual?: Accrual | null;
      /**
       * The Types whose Standing Time off pauses Accrual (ADR 0097), never
       * the Type itself: none where missing, and ignored while upfront.
       */
      pausedBy?: readonly string[];
      /** Missing or null inherits the layer above, none where none says. */
      waitingPeriod?: WaitingPeriodSetting | null;
      /**
       * Its Scheduling rules (ADR 0099), in order: none where missing.
       * Set whole with the rest, so an entry with none overrides the
       * layer above's.
       */
      schedulingRules?: readonly SchedulingRule[];
    }
  | ({ per: "rolling" } & RollingSetting)
  | ({ per: "occasion" } & OccasionSetting)
  | ({ per: "arrival" } & ArrivalSetting);

/** The ways a Type may count, as `Counting`'s `per` names them. */
export type CountingPer = Counting["per"];

/**
 * Whether a Type that counts `per` always sets its own unit, never leaving
 * it to the layers above.
 */
export const setsOwnUnit = (per: CountingPer) =>
  per === "arrival" || per === "occasion";

/** A Type that doesn't count. */
export const doesNotCount = { per: "none" } as const satisfies Counting;

/**
 * What `cases` makes of `counting`, by how it counts: one case for each
 * way a Type may count, so a new way fails the typecheck wherever it
 * isn't handled.
 */
export const byCounting = <R>(
  counting: Counting,
  cases: {
    [P in CountingPer]: (counting: Extract<Counting, { per: P }>) => R;
  },
): R => (cases[counting.per] as (counting: Counting) => R)(counting);

/**
 * All of one Type's settings in a Policy, set together: whether it needs
 * approval in advance, how far it may be backdated, and how it counts.
 */
export interface TypeSettings {
  approval: boolean;
  backdating: Backdating;
  counting: Counting;
}

/** What one Policy says of one Type: its settings, or that it withdraws it. */
export type PolicyEntry = TypeSettings | "withdrawn";

/**
 * The unit a Type with resolved `settings` (`resolveType`) counts in: its
 * per-Arrival or per-Occasion setting's, or the unit it sets, days where
 * it sets none.
 */
export const unitOf = ({ counting }: Pick<TypeSettings, "counting">): Unit =>
  counting.unit ?? "days";

/**
 * What Time off for no Arrival or Occasion counts in, where its Type has
 * resolved `settings`: hours or Working days. Entered before its Type came
 * to count in weeks or calendar days, it keeps the Working days it was counted in.
 */
export const workingUnitOf = (
  settings: Pick<TypeSettings, "counting">,
): DayUnit => (unitOf(settings) === "hours" ? "hours" : "days");

/**
 * Whether a Type with `settings` counts in hours, each Working day costing
 * its length, as a Standard day change Recounts.
 */
export const countsInHours = (settings: Pick<TypeSettings, "counting">) =>
  unitOf(settings) === "hours";

/** A unit as the Type dialog names it. */
export const unitNames = {
  days: "Days",
  hours: "Hours",
  weeks: "Weeks",
  calendarDays: "Calendar days",
} as const satisfies Record<Unit, string>;

/** What each unit makes a day cost, as the Type dialog says it. */
export const unitHints = {
  days: "Every Working day costs 1, a Half day 0.5",
  hours: "A Working day costs its length that date, a Half day half",
  weeks: "Whole weeks from the Arrival, every calendar day counting",
  calendarDays: "Every day costs 1, Working day or not",
} as const satisfies Record<Unit, string>;

/** As `unitHints`, for a Type counted per Occasion. */
export const occasionUnitHints = {
  ...unitHints,
  weeks: "Every calendar day counting, seven to a week",
} as const satisfies Record<OccasionUnit, string>;

/**
 * A new Type's first settings, by its Family: Leave needs approval, can't
 * be backdated and counts, with an Allowance of 20 days; Absence needs
 * none, is backdated without limit and doesn't count.
 */
export const familyDefaults = {
  leave: {
    approval: true,
    backdating: "none",
    counting: { per: "leaveYear", allowance: 20, carryOver: noCarryOver },
  },
  absence: {
    approval: false,
    backdating: "unlimited",
    counting: doesNotCount,
  },
} as const satisfies Record<Family, TypeSettings>;

/** The most days back a Type may be backdated by, short of without limit. */
export const mostBackdatingDays = 365;
/** The largest Allowance a Policy may give. */
export const mostAllowance = 366;
/** The most characters in a Type's name. */
export const mostTypeNameCharacters = 80;

/** When a Leave year starts: a day from 1 to 28, and a month from 1 to 12. */
export interface LeaveYear {
  day: number;
  month: number;
}

/**
 * What a Policy makes a Worker's Holidays (ADR 0078): Fixed, days off on
 * their dates, or Floating, Working days, as many days as the Worker has
 * Holidays added to the Entitlement of the Type with `typeId`.
 */
export type Holidays = { kind: "fixed" } | { kind: "floating"; typeId: string };

/** Holidays' two settings, as `policies.holidays` stores them. */
export type HolidaysKind = Holidays["kind"];

/** Holidays where no Policy sets them. */
export const fixedHolidays = { kind: "fixed" } as const satisfies Holidays;

/**
 * Holidays as the pages say them: "Fixed", or "Floating into Annual leave",
 * naming the Type by `typeName` (by its id when it has none).
 */
export const holidaysText = (
  holidays: Holidays,
  typeName: (typeId: string) => string | undefined,
) =>
  holidays.kind === "fixed"
    ? "Fixed"
    : `Floating into ${typeName(holidays.typeId) ?? holidays.typeId}`;

/**
 * What a Policy makes a Worker's Timesheet (ADR 0075): Off, Optional, or
 * Required from the day `from` (ISO), the one dated setting on a Policy.
 */
export type Timesheet =
  | { state: "off" }
  | { state: "optional" }
  | { state: "required"; from: string };

/** A Timesheet's three states, as `policies.timesheet` stores them. */
export type TimesheetState = Timesheet["state"];

/** The Timesheet where no Policy sets it, and as the Default ships. */
export const timesheetOff = { state: "off" } as const satisfies Timesheet;

/** The states from lowest to highest: an Account Policy may only raise. */
export const timesheetStates = [
  "off",
  "optional",
  "required",
] as const satisfies readonly TimesheetState[];

/** Whether `timesheet` is lower than `than`: Off, then Optional, then Required. */
export const timesheetLower = (timesheet: Timesheet, than: Timesheet) =>
  timesheetStates.indexOf(timesheet.state) <
  timesheetStates.indexOf(than.state);

/**
 * A Timesheet as the pages say it: "Off", "Optional", or "Required from
 * 4 Jan 2027".
 */
export const timesheetText = (timesheet: Timesheet) =>
  timesheet.state === "required"
    ? `Required from ${shortDayText(timesheet.from)}`
    : { off: "Off", optional: "Optional" }[timesheet.state];

/** The months, January first, as a Leave year's start names them. */
export const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** A Leave year's start as the pages say it: "1 January", "6 April". */
export const leaveYearText = ({ day, month }: LeaveYear) =>
  `${day} ${monthNames[month - 1]}`;

/** Days as the pages say them: "1 day", "2.5 days", "0 days". */
export const daysText = (days: number) => {
  const shown = shownDays(days);
  return `${shown} ${shown === 1 ? "day" : "days"}`;
};

/**
 * Days as Time shows them, to two decimal places: whole and half days
 * as they are, Accrual's fractions rounded (ADR 0097).
 */
export const shownDays = (days: number) => Math.round(days * 100) / 100;

/**
 * An amount in `unit` as Time shows it: days to two decimal places
 * ({@link shownDays}), minutes whole (ADR 0097).
 */
export const shownIn = (unit: DayUnit) => (amount: number) =>
  unit === "hours" ? Math.round(amount) : shownDays(amount);

/**
 * Minutes as hours and minutes, everywhere Time writes hours: "74h 19m",
 * "4h" with no minutes, "45m" under an hour, "−3h 15m" below nothing.
 */
export function hoursText(minutes: number) {
  // Accrual's fractions to the nearest minute (ADR 0097).
  const whole = Math.round(minutes);
  const sign = whole < 0 ? "−" : "";
  const size = Math.abs(whole);
  const hours = Math.floor(size / 60);
  const rest = size % 60;
  if (hours === 0 && rest > 0) return `${sign}${rest}m`;
  return rest === 0 ? `${sign}${hours}h` : `${sign}${hours}h ${rest}m`;
}

/**
 * An amount in `unit` as the pages say it: "2.5 days", "187h 30m", "52
 * weeks", "15 calendar days".
 */
export const amountText = (amount: number, unit: Unit) =>
  unit === "hours"
    ? hoursText(amount)
    : unit === "weeks"
      ? weeksText(amount)
      : unit === "calendarDays"
        ? calendarDaysText(amount)
        : daysText(amount);

/** Whether a Type needs approval, as a cell says it. */
export const approvalText = ({ approval }: TypeSettings) =>
  approval ? "Approval in advance" : "No approval";

/** How far back a Type may be entered, as a cell says it. */
export const backdatingText = ({ backdating }: TypeSettings) =>
  backdating === "none"
    ? "No backdating"
    : backdating === "unlimited"
      ? "Backdated without limit"
      : `Backdated up to ${daysText(backdating)}`;

/** Weeks as the pages say them: "1 week", "52 weeks". */
export const weeksText = (weeks: number) =>
  `${weeks} ${weeks === 1 ? "week" : "weeks"}`;

/** Calendar days as the pages say them: "1 calendar day", "15 calendar days". */
export const calendarDaysText = (days: number) =>
  `${days} calendar ${days === 1 ? "day" : "days"}`;

/** An amount in a per-Arrival unit: "52 weeks", "10 days", "75h". */
export const arrivalAmountText = (amount: number, unit: ArrivalUnit) =>
  amountText(amount, unit);

/**
 * A per-Arrival Allowance as a cell says it: "52 weeks an Arrival", "60
 * days an Arrival, 90 for two or more children", or "No limit but the
 * Window".
 */
export function arrivalAllowanceText({
  unit,
  allowance,
  allowanceForSeveral,
}: ArrivalSetting) {
  if (allowance === null) return "No limit but the Window";
  const several =
    allowanceForSeveral === null
      ? ""
      : `, ${unit === "hours" ? hoursText(allowanceForSeveral) : allowanceForSeveral} for two or more children`;
  return `${arrivalAmountText(allowance, unit)} an Arrival${several}`;
}

/** When a Window opens, as the pages say it: "on the day", "11 weeks before". */
export const windowOpensText = ({ opensWeeksBefore }: WindowSetting) =>
  opensWeeksBefore === 0
    ? "on the day"
    : `${weeksText(opensWeeksBefore)} before`;

/** When a Window closes, as the pages say it: "1 year after". */
export const windowClosesText = ({ closes }: WindowSetting) =>
  `${lengthText(closes)} after`;

/**
 * A Window as a cell says it: "From 11 weeks before to 1 year after",
 * "From the day to 52 weeks after".
 */
export const windowText = (window: WindowSetting) =>
  `From ${
    window.opensWeeksBefore === 0 ? "the day" : windowOpensText(window)
  } to ${windowClosesText(window)}`;

/**
 * A per-Occasion amount as a cell says it: "3 days an Occasion", "No
 * fixed amount, per Occasion", or, with a list, "Per Occasion, by Case".
 */
export const occasionAmountText = ({ unit, gives }: OccasionSetting) =>
  "cases" in gives
    ? "Per Occasion, by Case"
    : gives.allowance === null
      ? "No fixed amount, per Occasion"
      : `${amountText(gives.allowance, unit)} an Occasion`;

/** How long a Rolling period is, as the pages say it: "12 months", "1 week". */
export const rollingLengthText = ({ count, unit }: RollingSetting["length"]) =>
  unit === "weeks" ? weeksText(count) : monthsText(count);

/**
 * A per-Rolling-period amount as a cell says it: "5 days in any 12
 * months".
 */
export const rollingAmountText = ({
  unit = "days",
  allowance,
  length,
}: RollingSetting) =>
  `${amountText(allowance, unit)} in any ${rollingLengthText(length)}`;

/**
 * Whether a Type counts, and its Allowance in its unit, as a cell says it:
 * "25 days a year", "187h 30m a year", "5 days in any 12 months", "3 days
 * an Occasion", "Doesn’t count, in hours".
 */
export const allowanceText = ({ counting }: TypeSettings) =>
  byCounting(counting, {
    none: ({ unit }) =>
      unit === "hours" ? "Doesn’t count, in hours" : "Doesn’t count",
    leaveYear: ({ allowance, unit = "days" }) =>
      allowance === 0
        ? unit === "hours"
          ? "Counts in hours, no Allowance"
          : "Counts, no Allowance"
        : `${amountText(allowance, unit)} a year`,
    rolling: rollingAmountText,
    occasion: occasionAmountText,
    arrival: arrivalAllowanceText,
  });

/** Months as the pages say them: "1 month", "3 months". */
export const monthsText = (months: number) =>
  `${months} ${months === 1 ? "month" : "months"}`;

/**
 * A carry-over rule as a cell says it: "Up to 5 days carry over, for 3
 * months · a deficit carries", "No limit carries over, for 18 months",
 * or "Nothing carries over"; with two Tiers, a part for each, "Up to 20
 * days for 6 months · then no limit for 60 months". Its parts are
 * joined by `separator`, its caps in `unit`.
 */
export function carryOverText(
  rule: CarryOverRule,
  separator = " · ",
  unit: Unit = "days",
) {
  const { deficitCarries } = rule;
  const [{ cap, expiryMonths }, secondTier] = rule.tiers;
  const capText = (tierCap: Cap) =>
    tierCap === unlimited
      ? "no limit"
      : tierCap === null
        ? "nothing"
        : `up to ${amountText(tierCap, unit)}`;
  const carried =
    cap === null
      ? "Nothing carries over"
      : secondTier
        ? `${sentenceCase(capText(cap))} ${forMonthsText(expiryMonths)}${separator}then ${capText(secondTier.cap)} ${forMonthsText(secondTier.expiryMonths)}`
        : `${cap === unlimited ? "No limit carries" : `Up to ${amountText(cap, unit)} carry`} over${
            expiryMonths === null ? "" : `, for ${monthsText(expiryMonths)}`
          }`;
  return deficitCarries ? `${carried}${separator}a deficit carries` : carried;
}

/** `text` with its first letter in upper case. */
const sentenceCase = (text: string) =>
  `${text[0]!.toUpperCase()}${text.slice(1)}`;

/** How long days last, as the pages say it: "for 12 months", "for good". */
export const forMonthsText = (months: number | null) =>
  months === null ? "for good" : `for ${monthsText(months)}`;

/**
 * A protecting Type as a line of the Protected days row says it:
 * "Maternity leave, for 12 months", naming the Type by `typeName` (by its
 * id when it has none).
 */
export const protectorText = (
  { typeId, expiryMonths }: Protector,
  typeName: (typeId: string) => string | undefined,
) => `${typeName(typeId) ?? typeId}, ${forMonthsText(expiryMonths)}`;

/**
 * A Type's protecting Types in a line: "Maternity leave, for 12 months;
 * Sickness, for good", or "None".
 */
export const protectedDaysText = (
  protectedBy: readonly Protector[],
  typeName: (typeId: string) => string | undefined,
) =>
  protectedBy.length === 0
    ? "None"
    : protectedBy
        .map((protector) => protectorText(protector, typeName))
        .join("; ");

/**
 * A Policy's settings for a Type, in a sentence: its Allowance, approval
 * and backdating, and, for a Type that counts, its carry-over rule, then
 * its protecting Types if it has any, the Types pausing its Accrual,
 * named by `typeName`, and how many Scheduling rules it has, if any.
 */
export function entrySummary(
  entry: PolicyEntry | undefined,
  typeName: (typeId: string) => string | undefined = () => undefined,
) {
  if (entry === undefined) return "Not offered";
  if (entry === "withdrawn") return "Withdrawn";
  const allowance = allowanceText(entry);
  const ordinary = `${approvalText(entry).toLowerCase()}, ${backdatingText(entry).toLowerCase()}`;
  const settings = `${allowance}, ${ordinary}`;
  const proRatedText = (proRate: boolean) =>
    proRate ? "pro-rated by Working pattern" : "not pro-rated";
  return byCounting(entry.counting, {
    none: () => settings,
    leaveYear: ({
      carryOver,
      unit,
      proRate,
      accrual,
      pausedBy = [],
      waitingPeriod,
      schedulingRules = [],
    }) =>
      `${settings}, ${carryOverText(carryOver, ", ", unit).toLowerCase()}${
        carryOver.protectedBy.length === 0
          ? ""
          : `, its Protected days kept by ${protectedDaysText(carryOver.protectedBy, typeName)}`
      }${proRate === false ? ", not pro-rated" : ""}${accrual ? `, earned ${accrual}` : ""}${
        pausedBy.length === 0
          ? ""
          : `, paused by ${pausedBy.map((typeId) => typeName(typeId) ?? typeId).join(", ")}`
      }${waitingPeriod ? `, ${waitingPeriodText(waitingPeriod)}` : ""}${
        schedulingRules.length === 0
          ? ""
          : `, ${schedulingRules.length} ${schedulingRules.length === 1 ? "Scheduling rule" : "Scheduling rules"}`
      }`,
    rolling: ({ proRate }) => `${settings}, ${proRatedText(proRate)}`,
    occasion: ({ proRate, gives }) =>
      [
        allowance,
        ...("cases" in gives
          ? [caseCountText(gives.cases.length)]
          : deadlineAndBlocksText(gives)),
        ordinary,
        proRatedText(proRate),
      ].join(", "),
    // Approval and backdating are fixed for it, so go unsaid.
    arrival: (setting) =>
      `${allowanceText(entry)}, ${windowText(setting.window).toLowerCase()}, ${blocksText(setting)}`,
  });
}

/** The most months a carry-over rule's days last (ADR 0088), short of for good. */
export const mostCarriedMonths = 60;

/** The months a carry-over rule's expiry may be, short of for good. */
export const carryOverExpiryMonths = Array.from(
  { length: mostCarriedMonths },
  (_, index) => index + 1,
);

/** The most months a protecting Type keeps Protected days, short of for good. */
export const mostProtectedMonths = 60;

/** The months a protecting Type may keep Protected days, short of for good. */
export const protectedExpiryMonths = Array.from(
  { length: mostProtectedMonths },
  (_, index) => index + 1,
);

/**
 * The form field that says how long the Type with `typeId` keeps
 * Protected days, `never` or a number of months, sent only while it's
 * ticked.
 */
export const protectorField = (typeId: string) => `protectedBy.${typeId}`;

/**
 * The form field that says the Type with `typeId` pauses Accrual
 * (ADR 0097), sent only while it's ticked.
 */
export const pauserField = (typeId: string) => `pausedBy.${typeId}`;

/** The form's fields for each of `pausedBy`, as `pauserField` names them. */
export const pauserValues = (
  pausedBy: readonly string[],
): Record<string, string> =>
  Object.fromEntries(pausedBy.map((typeId) => [pauserField(typeId), "on"]));

/** The fields of the form that sets a Type's settings in a Policy. */
export const settingsFields = [
  "counts",
  "unit",
  "inheritedUnit",
  "approval",
  "backdating",
  "backdatingDays",
  "allowance",
  "allowanceMinutes",
  "accrual",
  "waitingPeriod",
  "waitingPeriodLength",
  "waitingPeriodVariant",
  "carriesOver",
  "carryOverNoLimit",
  "carryOverCap",
  "carryOverCapMinutes",
  "carryOverExpiry",
  "secondTier",
  "secondTierNoLimit",
  "secondTierCap",
  "secondTierCapMinutes",
  "secondTierExpiry",
  "deficitCarries",
  "protectedBy",
  "schedulingRules",
  "rollingAllowance",
  "rollingAllowanceMinutes",
  "rollingLength",
  "rollingLengthUnit",
  "rollingRuns",
  "occasionGives",
  "cases",
  "noFixedAmount",
  "occasionAllowance",
  "occasionAllowanceMinutes",
  "deadlineBy",
  "deadlineCount",
  "deadlineUnit",
  "arrivalUnit",
  "noLimit",
  "arrivalAllowance",
  "arrivalAllowanceMinutes",
  "several",
  "arrivalAllowanceForSeveral",
  "arrivalAllowanceForSeveralMinutes",
  "windowOpensWeeks",
  "windowCloses",
  "windowClosesUnit",
  "blocksLimited",
  "mostBlocks",
] as const;

/** The form's fields for each of `protectedBy`, as `protectorField` names them. */
export const protectorValues = (
  protectedBy: readonly Protector[],
): Record<string, string> =>
  Object.fromEntries(
    protectedBy.map(({ typeId, expiryMonths }) => [
      protectorField(typeId),
      expiryMonths === null ? "never" : String(expiryMonths),
    ]),
  );

/**
 * The fields an amount in `unit` is typed into, named `field`: in hours,
 * whole hours in `field` and the minutes left in `<field>Minutes`; else
 * the number in `field`.
 */
export const amountValues = (
  field: string,
  amount: number,
  unit: Unit,
): Record<string, string> =>
  unit === "hours"
    ? {
        [field]: String(Math.floor(amount / 60)),
        [`${field}Minutes`]: String(amount % 60),
      }
    : { [field]: String(amount) };

/**
 * The form's fields that set `settings` whole, as the settings form sends
 * them: a field ticked is present, one not ticked absent. Counting per
 * Leave year or per Rolling period with its unit left to the layers above, its amounts are in
 * `inherited`, the unit they come to.
 */
export function settingsValues(
  { approval, backdating, counting }: TypeSettings,
  inherited: DayUnit = "days",
): Record<string, string> {
  const unit = counting.unit ?? undefined;
  return {
    ...(approval && { approval: "on" }),
    backdating: typeof backdating === "number" ? "days" : backdating,
    ...(typeof backdating === "number" && {
      backdatingDays: String(backdating),
    }),
    counts: counting.per,
    ...(unit && { unit }),
    ...byCounting<Record<string, string>>(counting, {
      none: () => ({}),
      leaveYear: ({
        unit = inherited,
        allowance,
        carryOver,
        accrual,
        pausedBy = [],
        waitingPeriod,
        schedulingRules = [],
      }) => {
        const [first, second] = carryOver.tiers;
        return {
          ...(counting.unit === undefined && {
            unit: inheritUnit,
            inheritedUnit: inherited,
          }),
          ...amountValues("allowance", allowance, unit),
          ...(accrual && { accrual }),
          ...(waitingPeriod &&
            (waitingPeriod === "none"
              ? { waitingPeriod }
              : {
                  waitingPeriod: waitingPeriod.unit,
                  waitingPeriodLength: String(waitingPeriod.length),
                  waitingPeriodVariant: waitingPeriod.variant,
                })),
          ...(first.cap !== null && {
            carriesOver: "on",
            ...(first.cap === unlimited
              ? { carryOverNoLimit: "on" }
              : amountValues("carryOverCap", first.cap, unit)),
            carryOverExpiry: expiryValue(first.expiryMonths),
          }),
          ...(first.cap !== null &&
            second && {
              secondTier: "on",
              ...(second.cap === unlimited
                ? { secondTierNoLimit: "on" }
                : second.cap === null
                  ? {}
                  : amountValues("secondTierCap", second.cap, unit)),
              secondTierExpiry: expiryValue(second.expiryMonths),
            }),
          ...(carryOver.deficitCarries && { deficitCarries: "on" }),
          ...protectorValues(carryOver.protectedBy),
          ...pauserValues(pausedBy),
          ...schedulingRulesValues(schedulingRules),
        };
      },
      rolling: ({ unit, allowance, length, runs, proRate }) => ({
        ...(unit === undefined && {
          unit: inheritUnit,
          inheritedUnit: inherited,
        }),
        ...amountValues("rollingAllowance", allowance, unit ?? inherited),
        rollingLength: String(length.count),
        rollingLengthUnit: length.unit,
        rollingRuns: runs,
        ...(proRate && { proRate: "on" }),
      }),
      occasion: ({ unit, proRate, gives }) => ({
        ...("cases" in gives
          ? casesValues(
              gives.cases.map((one) => ({
                name: one.name,
                ...occasionAmountValues(one, unit),
              })),
            )
          : occasionAmountValues(gives, unit)),
        ...(proRate && { proRate: "on" }),
      }),
      arrival: ({
        unit,
        allowance,
        allowanceForSeveral,
        window,
        mostBlocks,
      }) => ({
        arrivalUnit: unit,
        ...(allowance === null
          ? { noLimit: "on" }
          : amountValues("arrivalAllowance", allowance, unit)),
        ...(allowance !== null &&
          allowanceForSeveral !== null && {
            several: "on",
            ...amountValues(
              "arrivalAllowanceForSeveral",
              allowanceForSeveral,
              unit,
            ),
          }),
        windowOpensWeeks: String(window.opensWeeksBefore),
        windowCloses: String(window.closes.count),
        windowClosesUnit: window.closes.unit,
        ...(mostBlocks !== null && {
          blocksLimited: "on",
          mostBlocks: String(mostBlocks),
        }),
      }),
    }),
  };
}

/**
 * The form's field for a Type's Scheduling rules: JSON, the list in order,
 * absent for none.
 */
export const schedulingRulesValues = (
  rules: readonly SchedulingRule[],
): Record<string, string> =>
  rules.length === 0 ? {} : { schedulingRules: JSON.stringify(rules) };

/** How long a Tier's days last, as the form sends it: `never` for good. */
const expiryValue = (months: number | null) =>
  months === null ? "never" : String(months);

/** The fields of the form that adds or renames a Type. */
export const typeFields = ["typeName", "family"] as const;

/** The fields of the form that sets a Policy's Leave year. */
export const leaveYearFields = ["day", "month"] as const;

/** The fields of the form that sets a Policy's Holidays. */
export const holidaysFields = ["holidays", "holidaysTypeId"] as const;

/**
 * What saving a Standard day Recounts, in words: the Time off still to
 * come, in `typesInHours`, of the Policy's Workers with no Working
 * pattern, or nothing where no Type counts in hours.
 */
export function standardDayEffect(typesInHours: readonly string[]) {
  if (typesInHours.length === 0) {
    return "No Type counts in hours here, so saving Recounts nothing.";
  }
  const names =
    typesInHours.length === 1
      ? typesInHours[0]
      : `${typesInHours.slice(0, -1).join(", ")} and ${typesInHours.at(-1)}`;
  return `Saving Recounts the Time off still to come in ${names} of this Policy’s Workers with no Working pattern. Days gone keep their count.`;
}

/** The fields of the form that sets a Policy's Standard day. */
export const standardDayFields = ["standardDay"] as const;

/** The fields of the form that sets a Policy's Full-time week. */
export const fullTimeWeekFields = ["fullTimeWeek"] as const;

/**
 * A Full-time week as the grid says it: "5 days, 37h 30m", or, where no
 * Policy sets one, "Working week × 8h", by the Standard day `standardDay`.
 */
export const fullTimeWeekText = (
  fullTimeWeek: FullTimeWeek | null,
  standardDay: number,
) =>
  fullTimeWeek
    ? `${daysText(fullTimeWeek.days)}, ${hoursText(fullTimeWeek.minutes)}`
    : `Working week × ${hoursText(standardDay)}`;

/** Whether a Type's Allowance is pro-rated, as its cell says it. */
export const proRateText = (proRate: boolean | null | undefined) =>
  proRate === false ? "Not pro-rated" : "Pro-rated by Working pattern";

/** The fields of the form that sets a Policy's Timesheet. */
export const timesheetFields = ["timesheet", "timesheetFrom"] as const;

/** What a Type counted `how` says of a Leave year's settings sent with it. */
const yearlySettingsRefused = (how: string) =>
  `A Type counted ${how} has no Accrual, Waiting period, Carry-over, Protected days or Scheduling rules of its own`;

/** What a form's fields say when they're wrong. */
export const policyMessages = {
  typeName: "Give the Type a name",
  shorterTypeName: `Keep the name to ${mostTypeNameCharacters} characters`,
  family: "Choose Leave or Absence",
  backdating: "Choose how far back it may be entered",
  backdatingDays: `Give a whole number of days from 1 to ${mostBackdatingDays}`,
  allowance: `Give an Allowance in whole or half days, from 0 to ${mostAllowance}`,
  allowanceHours: `Give an Allowance in whole hours and minutes, from 0 to ${mostAllowance * 24}h`,
  carryOverCap: `Give the most days carried over in whole or half days, from 0.5 to ${mostAllowance}`,
  carryOverCapHours: `Give the most carried over in whole hours and minutes, from 1m to ${mostAllowance * 24}h`,
  carryOverExpiry: `Choose how long carried days last: 1 to ${mostCarriedMonths} months, or for good`,
  secondTierLonger:
    "Make the second Tier last longer than the first: its days are filled first",
  counts: "Choose how it counts",
  notPerRolling: yearlySettingsRefused("per Rolling period"),
  notPerOccasion: yearlySettingsRefused("per Occasion"),
  rollingLength: {
    months: `Give a whole number of months from 1 to ${mostRollingLength.months}`,
    weeks: `Give a whole number of weeks from 1 to ${mostRollingLength.weeks}`,
  },
  rollingLengthUnit: "Choose months or weeks",
  rollingRuns: "Choose back from each day taken",
  accrual: "Choose upfront or monthly",
  waitingPeriod: "Choose none, months, weeks or days",
  waitingPeriodVariant: "Choose what happens during the Waiting period",
  arrivalUnit: "Choose weeks, Working days or hours",
  unit: "Choose days or hours",
  occasionUnit: "Choose days, hours, weeks or calendar days",
  cases: `List 1 to ${mostCases} Cases`,
  caseName: "Give the Case a name",
  shorterCaseName: `Keep the name to ${mostCaseNameCharacters} characters`,
  caseNameTaken: "Another Case here has this name",
  deadlineBy: "Choose no Deadline, to start by, or to finish by",
  deadlineCount: "Give a whole number for the Deadline, at most 18 years",
  deadlineUnit: "Choose weeks, months or years",
  wholeWeeks: `Give an Allowance in whole weeks, from 0 to ${mostAllowance}`,
  wholeCalendarDays: `Give an Allowance in whole calendar days, from 0 to ${mostAllowance}`,
  windowOpensWeeks: `Give whole weeks from 0 to ${mostWindowOpensWeeks}`,
  windowCloses: "Give the Window’s close, at most 18 years after",
  windowClosesUnit: "Choose weeks, months or years",
  mostBlocks: `Give a whole number of Blocks from 1 to ${mostBlocksLimit}`,
  protectedBy: `Choose how long each Type keeps them: 1 to ${mostProtectedMonths} months, or for good`,
  day: "Give a day from 1 to 28",
  month: "Choose a month",
  holidays: "Choose Fixed or Floating",
  holidaysTypeId: "Choose the Type they’re added to",
  timesheet: "Choose Off, Optional or Required",
  timesheetFrom: "Give the date it applies from",
  standardDay: "Give whole hours and minutes, more than 0 and at most 24h",
  fullTimeWeek:
    "Give both: 1 to 7 days a week, and more than 0 hours, at most 24h a day",
} as const;

/** What a name already taken says, naming whether its holder is Archived. */
export const typeNameTaken = ({
  name,
  archived,
}: {
  name: string;
  archived: boolean;
}) =>
  archived
    ? `An Archived Type is already called ${name}`
    : `Another Type is already called ${name}`;

/** A Policy's layer: the Default, a Country's, or an Account's in a Country. */
export interface PolicyAddress {
  country: string | null;
  accountId: string | null;
}

/**
 * A Policy's address, by its layer: `/policies/default`,
 * `/policies/<country>` or `/policies/<country>/<account id>`.
 */
export const policyHref = ({ country, accountId }: PolicyAddress) =>
  country === null
    ? "/policies/default"
    : accountId === null
      ? `/policies/${country}`
      : `/policies/${country}/${accountId}`;

/**
 * A Policy's name, as its layer gives it, Policies having none of their
 * own: "Default", the Country's name, or "Acme in Netherlands".
 */
export function policyName(
  { country, accountId }: PolicyAddress,
  accountName?: string | null,
) {
  if (country === null) return "Default";
  const place = isCountry(country) ? countryName(country) : country;
  if (accountId === null) return place;
  return `${accountName ?? "Unknown account"} in ${place}`;
}
