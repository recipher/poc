/**
 * Types and Policies as the pages and the data share them (ADR 0070): the
 * Families, a Type's settings in a Policy, a Leave year's start, and how
 * each is worded. Client-safe: no server code.
 */
import { countryName, isCountry } from "@poc/ui/lib/countries";
import { formatDate } from "@poc/ui/lib/date";
import { regionName } from "@poc/ui/lib/regions";

import { caseCountText, type OccasionCases } from "./cases.ts";
import {
  type CountedIn,
  type DayCount,
  dayCountField,
  dayCountOf,
  dayCountText,
} from "./day-counts.ts";
import { monthsText } from "./days.ts";
import type { LayerAddress } from "./effective-policy.ts";
import {
  blocksText,
  type Deadline,
  deadlineAndBlocksText,
  lengthText,
} from "./deadlines.ts";
import {
  mostRollingLength,
  type RollingSetting,
  rollingSpanText,
} from "./rolling-setting.ts";
import type { SchedulingRule } from "./scheduling.ts";
import { mostStepYears, type Steps } from "./steps.ts";
import {
  mostLeaveYearDay,
  type NthLeaveYear,
  nthLeaveYears,
} from "./leave-year-setting.ts";
import { inText } from "./place-names.ts";
import {
  byUnit,
  countsEveryDay,
  heldInMinutes,
  type Unit,
} from "./unit-facts.ts";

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
 * The units that count Working days: what a Type may have in calendar days
 * too is in `leaveYearUnits`.
 */
export const dayUnits = ["days", "hours"] as const;

/**
 * What the Type dialog sends as its unit to leave it to the layers above,
 * with the unit they come to as `inheritedUnit`, its amounts typed in it.
 */
export const inheritUnit = "inherit";

/** A unit that counts Working days. */
export type DayUnit = (typeof dayUnits)[number];

/** Whether `unit`, as a form or a Change holds it, is one of `dayUnits`. */
export const isDayUnit = (unit: unknown): unit is DayUnit =>
  dayUnits.some((known) => known === unit);

/**
 * The units a Type may count in per Leave year, per Rolling period or
 * where it doesn't count: any way that may leave its unit to the layers
 * above.
 */
export const leaveYearUnits = ["days", "hours", "calendarDays"] as const;

/** One of `leaveYearUnits`, and so what a Balance is in. */
export type LeaveYearUnit = (typeof leaveYearUnits)[number];

/** Whether `unit`, as a form or a Change holds it, is one of `leaveYearUnits`. */
export const isLeaveYearUnit = (unit: unknown): unit is LeaveYearUnit =>
  leaveYearUnits.some((known) => known === unit);

/** The units a Type counted per Arrival may count in, weeks first. */
export const arrivalUnits = ["weeks", "days", "hours", "calendarDays"] as const;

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
 * A Type's per-Arrival setting (ADR 0083): its unit, and in calendar days
 * its Day count, every day where missing; its Allowance for one
 * Arrival, in whole weeks, whole and half Working days, whole calendar days
 * or whole minutes, 0 allowed, or
 * `null`, no limit but the Window; another for two or more children, or
 * `null`, the same; its Window; and the most Blocks it's usually taken
 * in, or `null`, any number. An Arrival stores it whole for each Type.
 */
export interface ArrivalSetting {
  unit: ArrivalUnit;
  dayCount?: DayCount;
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
 * A Type's per-Occasion setting (ADR 0103): its unit, and in calendar days
 * its Day count, every day where missing; whether its
 * Allowances are pro-rated by a Working pattern, never in weeks or calendar
 * days, where every day counts, and what it gives for each Occasion: one
 * amount, or a list of Cases each with its own.
 */
export interface OccasionSetting {
  unit: OccasionUnit;
  dayCount?: DayCount;
  proRate: boolean;
  gives: OccasionAmount | OccasionCases;
}

/**
 * What `policy_types.occasion_gives` says a Type gives for an Occasion: one
 * with Cases says nothing there, but `occasion_by_case`.
 */
export type OccasionGives = "amount" | "noFixedAmount";

/** When the Allowance is earned in a Leave year (ADR 0097). */
export const accrualChoices = ["upfront", "monthly"] as const;
export type Accrual = (typeof accrualChoices)[number];

/** When leave earned by Accrual can be taken (ADR 0125). */
export const canBeTakenChoices = ["asEarned", "nextYear"] as const;
export type CanBeTaken = (typeof canBeTakenChoices)[number];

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
  lengthText({ count: length, unit });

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

export const wholeLastYearChoices = ["off", ...nthLeaveYears] as const;
export type WholeLastYearFrom = (typeof wholeLastYearChoices)[number];

/** An amount for each full month of a joiner's first Leave year, up to a most, in the Type's unit. */
export interface FirstYearByMonth {
  amount: number;
  most: number;
}

/**
 * How a Type counts against an Entitlement, as a Policy sets it: not at
 * all; per Leave year, with an Allowance a Leave year, 0 allowed, and a
 * carry-over rule; per Rolling period or per Occasion, by its setting for
 * either; or per Arrival, by its per-Arrival setting. Only a Type that counts per Leave
 * year has a carry-over rule. A Type counted neither per Occasion nor per
 * Arrival has a `unit`, or leaves it to the layers above, days where they
 * set none (`resolveType`): missing, or for one that doesn't count `null`. The Allowance and cap are in whole and half days, whole
 * minutes in hours, or whole calendar days.
 * One that counts per Leave year is pro-rated by a Worker's Working
 * patterns (`proRate`) unless it says `false`; `null` or missing leaves it
 * to the layer above, and pro-rates where none says. One in calendar days
 * never is, and says nothing of it (ADR 0119); its Day count (`dayCount`)
 * says which days count, every one where missing, whatever the layers above
 * say.
 */
export type Counting =
  | { per: "none"; unit?: LeaveYearUnit | null; dayCount?: DayCount }
  | {
      per: "leaveYear";
      unit?: LeaveYearUnit;
      dayCount?: DayCount;
      allowance: number;
      /**
       * Its Steps (ADR 0105), each a Length of service and the Allowance
       * from then on: none where missing. Set whole with the rest, so an
       * entry with none overrides the layer above's.
       */
      steps?: Steps;
      carryOver: CarryOverRule;
      proRate?: boolean | null;
      /**
       * Whether more than full-time scales the Allowance up, as less scales
       * it down: `null` or missing leaves it to the layer above, and is off
       * where none says. Only where it's pro-rated (`isScaledUp`).
       */
      scalesUp?: boolean | null;
      /**
       * Whether a joiner has the whole Allowance in their first Leave year,
       * not cut down at their Start date: `null` or missing leaves it to the
       * layer above, and is off where none says. Only where the Allowance is
       * given upfront (`givesWholeFirstYear`).
       */
      wholeFirstYear?: boolean | null;
      /**
       * What a joiner has in their first Leave year in place of the Allowance's
       * share: with `wholeFirstYear` false, as the two are one choice, which a
       * layer sets or leaves together. Only where the Allowance is given
       * upfront (`givesFirstYearByMonth`).
       */
      firstYearByMonth?: FirstYearByMonth;
      /**
       * From which Leave year a leaver has the whole Allowance in their last,
       * not cut down at their Leaving date, or `off`: `null` or missing leaves
       * it to the layer above, and is off where none says. Only where the
       * Allowance is given upfront (`givesWholeLastYearFrom`).
       */
      wholeLastYearFrom?: WholeLastYearFrom | null;
      /** Missing or null inherits the layer above, upfront where none says. */
      accrual?: Accrual | null;
      /**
       * Whether what Accrual earns can be taken as it's earned, or only from
       * the next Leave year (ADR 0125): `null` or missing leaves it to the
       * layer above, as it's earned where none says. Ignored while upfront
       * (`isTakenNextYear`).
       */
      canBeTaken?: CanBeTaken | null;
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

/** `unit` where it counts Working days, else days. */
export const dayUnitOf = (unit: Unit): DayUnit =>
  ({
    days: "days" as const,
    hours: "hours" as const,
    weeks: "days" as const,
    calendarDays: "days" as const,
  })[unit];

/** `unit` where a Type counting neither per Arrival nor per Occasion may be in it, else Working days. */
export const leaveYearUnitOf = (unit: Unit): LeaveYearUnit =>
  unit === "calendarDays" ? unit : dayUnitOf(unit);

/**
 * What Time off for no Arrival or Occasion counts in, where its Type has
 * resolved `settings`: the unit they set. Entered before its Type came to
 * count per Arrival or per Occasion, in weeks or calendar days, it keeps
 * the Working days it was counted in.
 */
export const workingUnitOf = (
  settings: Pick<TypeSettings, "counting">,
): LeaveYearUnit =>
  setsOwnUnit(settings.counting.per)
    ? dayUnitOf(unitOf(settings))
    : leaveYearUnitOf(unitOf(settings));

/** The Day count `settings` say, nothing where every day counts. */
export const dayCountSetBy = ({ counting }: Pick<TypeSettings, "counting">) =>
  counting.dayCount;

/**
 * What Time off for no Arrival or Occasion counts in, where its Type has
 * resolved `settings`: its unit (`workingUnitOf`) and, in calendar days, its
 * Day count.
 */
export const settingsCountedIn = (
  settings: Pick<TypeSettings, "counting">,
): CountedIn => {
  const unit = workingUnitOf(settings);
  const dayCount = dayCountSetBy(settings);
  return { unit, ...dayCountField(dayCountOf({ unit, dayCount })) };
};

/**
 * Whether a Type with `settings` counts in hours, each Working day costing
 * its length, as a Standard day change Recounts.
 */
export const countsInHours = (settings: Pick<TypeSettings, "counting">) =>
  heldInMinutes(unitOf(settings));

/** A unit as the Type dialog names it. */
export const unitNames = {
  days: "Days",
  hours: "Hours",
  weeks: "Weeks",
  calendarDays: "Calendar days",
} as const satisfies Record<Unit, string>;

/** `unit` as a sentence says it: "hours". */
export const unitWord = (unit: Unit) => unitNames[unit].toLowerCase();

/** What each unit makes a day cost, as the Type dialog says it. */
export const unitHints = {
  days: "Every Working day costs 1, a Half day 0.5",
  hours: "A Working day costs its length that date, a Half day half",
  weeks: "Whole weeks from the Arrival, every calendar day counting",
  calendarDays:
    "Days from the first to the last cost 1 each, Working days or not",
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
    ? `Required from ${formatDate(timesheet.from)}`
    : { off: "Off", optional: "Optional" }[timesheet.state];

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
export const shownIn = (unit: LeaveYearUnit) => (amount: number) =>
  byUnit(unit, {
    days: () => shownDays(amount),
    hours: () => Math.round(amount),
    calendarDays: () => shownDays(amount),
  });

/**
 * An amount in `unit` as a figure beside others that say the unit: a bare
 * number, or in hours, "187h 30m".
 */
export const figureText = (amount: number, unit: Unit) =>
  byUnit(unit, {
    days: () => String(shownDays(amount)),
    hours: () => hoursText(amount),
    weeks: () => String(amount),
    calendarDays: () => String(shownDays(amount)),
  });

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

/** A day's length in words, for a label: "7 hours 30 minutes", "1 hour". */
export function lengthInWords(minutes: number) {
  const some = (count: number, noun: string) =>
    count > 0 && `${count} ${noun}${count === 1 ? "" : "s"}`;
  return [some(Math.floor(minutes / 60), "hour"), some(minutes % 60, "minute")]
    .filter(Boolean)
    .join(" ");
}

/**
 * An amount in `unit` as the pages say it: "2.5 days", "187h 30m", "52
 * weeks", "15 calendar days".
 */
export const amountText = (amount: number, unit: Unit) =>
  byUnit(unit, {
    days: () => daysText(amount),
    hours: () => hoursText(amount),
    weeks: () => weeksText(amount),
    calendarDays: () => calendarDaysText(amount),
  });

/** Which days a Type in calendar days counts, as its summary says it: nothing in any other unit. */
export const countsDaysText = (counting: Parameters<typeof dayCountOf>[0]) => {
  const dayCount = dayCountOf(counting);
  return dayCount && `counting ${dayCountText(dayCount)}`;
};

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
export const calendarDaysText = (days: number) => {
  const shown = shownDays(days);
  return `${shown} calendar ${shown === 1 ? "day" : "days"}`;
};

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
      : `, ${figureText(allowanceForSeveral, unit)} for two or more children`;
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

/**
 * A per-Rolling-period amount as a cell says it: "5 days in any 12
 * months", "80h in 12 months from the first day taken".
 */
export const rollingAmountText = ({
  unit = "days",
  allowance,
  ...period
}: RollingSetting) =>
  `${amountText(allowance, unit)} ${rollingSpanText(period)}`;

/**
 * Whether a Type counts, and its Allowance in its unit, as a cell says it:
 * "25 days a year", "187h 30m a year", "5 days in any 12 months", "3 days
 * an Occasion", "Doesn’t count, in hours"; with Steps (ADR 0105), "10
 * days, then by Step".
 */
export const allowanceText = ({ counting }: Pick<TypeSettings, "counting">) =>
  byCounting(counting, {
    none: ({ unit }) =>
      byUnit(unit ?? "days", {
        days: () => "Doesn’t count",
        hours: () => "Doesn’t count, in hours",
        calendarDays: () => "Doesn’t count, in calendar days",
      }),
    leaveYear: ({ allowance, steps, unit = "days" }) =>
      steps
        ? `${amountText(allowance, unit)}, then by Step`
        : allowance === 0
          ? byUnit(unit, {
              days: () => "Counts, no Allowance",
              hours: () => "Counts in hours, no Allowance",
              calendarDays: () => "Counts in calendar days, no Allowance",
            })
          : `${amountText(allowance, unit)} a year`,
    rolling: rollingAmountText,
    occasion: occasionAmountText,
    arrival: arrivalAllowanceText,
  });

/** How a Type counted per Leave year counts. */
export type PerLeaveYear = Extract<Counting, { per: "leaveYear" }>;

/** How `settings` count their Type per Leave year, where they do. */
export const perYearOf = ({ counting }: Pick<TypeSettings, "counting">) =>
  counting.per === "leaveYear" ? counting : undefined;

/**
 * What a Leave year's Time off and Balance of a Type counted in `unit` today
 * are in: the unit its Carry-over fixed as it `closed`, where the Type has
 * come into or out of calendar days since, as a closed year's Time off is
 * never counted again (ADR 0119).
 */
export const unitOfYear = <Of extends Unit>(
  unit: Of,
  closed: LeaveYearUnit | undefined,
): Of | LeaveYearUnit =>
  closed === undefined || countsEveryDay(closed) === countsEveryDay(unit)
    ? unit
    : closed;

/**
 * A carry-over rule as a cell says it: "Up to 5 days carry over, for 3
 * months · a deficit carries", "All that’s left carries over, for 18 months",
 * or "Nothing carries over"; with two Tiers, a part for each, "Up to 20
 * days for 6 months · then no limit for 60 months". Its parts are
 * joined by `separator`, its caps in `unit`.
 */
export function carryOverText(
  rule: CarryOverRule,
  separator = " · ",
  unit: Unit,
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
        : `${cap === unlimited ? "All that’s left carries" : `Up to ${amountText(cap, unit)} carry`} over${
            expiryMonths === null ? "" : `, for ${monthsText(expiryMonths)}`
          }`;
  return deficitCarries ? `${carried}${separator}a deficit carries` : carried;
}

/** `text` with its first letter in lower case, to go on a sentence. */
const goingOn = (text: string) => `${text[0]!.toLowerCase()}${text.slice(1)}`;

/** `text` with its first letter in upper case. */
export const sentenceCase = (text: string) =>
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
 * named by `typeName`, and how many Scheduling rules it has, if any. Its
 * Allowance is said by `allowanceOf`, so its Steps may be said in full.
 */
export function entrySummary(
  entry: PolicyEntry | undefined,
  typeName: (typeId: string) => string | undefined = () => undefined,
  allowanceOf: (settings: TypeSettings) => string = allowanceText,
) {
  if (entry === undefined) return "Not offered";
  if (entry === "withdrawn") return "Withdrawn";
  const allowance = allowanceOf(entry);
  const ordinary = `${approvalText(entry).toLowerCase()}, ${backdatingText(entry).toLowerCase()}`;
  const settings = `${allowance}, ${ordinary}`;
  const daysCounted = countsDaysText({
    unit: unitOf(entry),
    dayCount: dayCountSetBy(entry),
  });
  const countedText = daysCounted ? `, ${daysCounted}` : "";
  const proRatedText = (proRate: boolean) =>
    proRate ? "pro-rated by Working pattern" : "not pro-rated";
  return byCounting(entry.counting, {
    none: () => `${settings}${countedText}`,
    leaveYear: ({
      carryOver,
      unit = "days",
      proRate,
      scalesUp,
      accrual,
      canBeTaken,
      pausedBy = [],
      waitingPeriod,
      wholeFirstYear,
      firstYearByMonth,
      wholeLastYearFrom,
      schedulingRules = [],
    }) =>
      `${settings}${countedText}, ${goingOn(carryOverText(carryOver, ", ", unit))}${
        carryOver.protectedBy.length === 0
          ? ""
          : `, its Protected days kept by ${protectedDaysText(carryOver.protectedBy, typeName)}`
      }${proRate === false ? ", not pro-rated" : ""}${
        scalesUp == null || proRate === false || countsEveryDay(unit)
          ? ""
          : `, ${goingOn(scaledUpText(scalesUp))}`
      }${accrual ? `, earned ${accrual}` : ""}${
        canBeTaken == null || accrual === "upfront"
          ? ""
          : `, ${goingOn(canBeTakenText(canBeTaken))}`
      }${
        pausedBy.length === 0
          ? ""
          : `, paused by ${pausedBy.map((typeId) => typeName(typeId) ?? typeId).join(", ")}`
      }${waitingPeriod ? `, ${waitingPeriodText(waitingPeriod)}` : ""}${
        wholeFirstYear == null || accrual === "monthly"
          ? ""
          : `, ${goingOn(
              firstYearByMonth && !wholeFirstYear
                ? firstYearByMonthText(firstYearByMonth, unit)
                : wholeFirstYearText(wholeFirstYear),
            )}`
      }${
        wholeLastYearFrom == null || accrual === "monthly"
          ? ""
          : `, ${goingOn(wholeLastYearText(wholeLastYearFrom))}`
      }${
        schedulingRules.length === 0
          ? ""
          : `, ${schedulingRules.length} ${schedulingRules.length === 1 ? "Scheduling rule" : "Scheduling rules"}`
      }`,
    rolling: ({ proRate }) =>
      `${settings}${countedText || `, ${proRatedText(proRate)}`}`,
    occasion: ({ proRate, dayCount, gives }) =>
      [
        allowance,
        ...("cases" in gives
          ? [caseCountText(gives.cases.length)]
          : deadlineAndBlocksText(gives)),
        ordinary,
        proRatedText(proRate),
        ...(dayCount && daysCounted ? [daysCounted] : []),
      ].join(", "),
    // Approval and backdating are fixed for it, so go unsaid.
    arrival: (setting) =>
      `${allowanceText(entry)}, ${windowText(setting.window).toLowerCase()}, ${blocksText(setting)}${countedText}`,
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

/** The fields of the form that adds or renames a Type. */
export const typeFields = ["typeName", "family"] as const;

/** The fields of the form that sets a Policy's Leave year. */
export const leaveYearFields = ["from", "day", "month", "months"] as const;

/** The fields of the form that sets a Policy's Holidays. */
export const holidaysFields = ["holidays", "holidaysTypeId"] as const;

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

/**
 * Whether a Type counted by `counting`, resolved, scales its Allowance up for
 * more than full-time: only where it's pro-rated, so never in calendar days.
 */
export const isScaledUp = ({
  scalesUp,
  proRate,
  unit = "days",
}: Pick<PerLeaveYear, "scalesUp" | "proRate" | "unit">) =>
  scalesUp === true && proRate !== false && !countsEveryDay(unit);

/** Whether an Allowance scales up, as a cell and a Change say it. */
export const scaledUpText = (scalesUp: boolean) =>
  scalesUp
    ? "More than the Allowance above full-time"
    : "Never more than the Allowance";

/**
 * Whether a Type counted by `counting`, resolved, gives joiners the whole
 * first Leave year: only where its Allowance is given upfront.
 */
export const givesWholeFirstYear = ({
  wholeFirstYear,
  accrual,
}: Pick<PerLeaveYear, "wholeFirstYear" | "accrual">) =>
  wholeFirstYear === true && accrual !== "monthly";

/**
 * What a Type counted by `counting`, resolved, gives joiners for each full
 * month of their first Leave year: none where it gives them a share or the
 * whole of it, or its Allowance isn't given upfront.
 */
export const givesFirstYearByMonth = ({
  firstYearByMonth,
  wholeFirstYear,
  accrual,
}: Pick<PerLeaveYear, "firstYearByMonth" | "wholeFirstYear" | "accrual">):
  FirstYearByMonth | undefined =>
  wholeFirstYear === true || accrual === "monthly"
    ? undefined
    : firstYearByMonth;

/**
 * Whether what a Type counted by `counting`, resolved, earns can be taken only
 * from the next Leave year (ADR 0125): only where it's earned by Accrual.
 */
export const isTakenNextYear = ({
  canBeTaken,
  accrual,
}: Pick<PerLeaveYear, "canBeTaken" | "accrual">) =>
  canBeTaken === "nextYear" && accrual === "monthly";

/** When leave can be taken, as a cell and a Change say it. */
export const canBeTakenText = (canBeTaken: CanBeTaken) =>
  canBeTaken === "nextYear"
    ? "Can be taken from the next Leave year"
    : "Can be taken as it’s earned";

/** The fewest months what's earned must last once carried over, to be taken only from the next Leave year. */
const fewestMonthsToTake = 12;

/**
 * Whether `rule` carries over all that a Leave year earned, for at least the
 * whole of the next: what leave taken only from the next needs (ADR 0125).
 */
const carriesAllToTake = ({ tiers }: CarryOverRule) =>
  tiers.some(
    (tier) =>
      tier?.cap === unlimited &&
      (tier.expiryMonths === null || tier.expiryMonths >= fewestMonthsToTake),
  );

/** Whether a Type counted so has leave taken only from the next Leave year that its Carry-over wouldn't keep that long (ADR 0125). */
export const losesLeaveToTake = (
  counting: Pick<PerLeaveYear, "accrual" | "canBeTaken" | "carryOver">,
) => isTakenNextYear(counting) && !carriesAllToTake(counting.carryOver);

/** Whether joiners get the whole first Leave year, as a cell and a Change say it. */
export const wholeFirstYearText = (wholeFirstYear: boolean) =>
  wholeFirstYear
    ? "Joiners get the whole first Leave year"
    : "Joiners get a share of the first Leave year";

/** What joiners get by the month, as a cell and a Change say it. */
export const firstYearByMonthText = (
  { amount, most }: FirstYearByMonth,
  unit: LeaveYearUnit,
) =>
  `Joiners get ${amountText(amount, unit)} for each full month of the first Leave year, up to ${amountText(most, unit)}`;

/**
 * From which Leave year a Type counted by `counting`, resolved, gives leavers
 * the whole of their last: none where it doesn't, or its Allowance isn't given
 * upfront.
 */
export const givesWholeLastYearFrom = ({
  wholeLastYearFrom,
  accrual,
}: Pick<PerLeaveYear, "wholeLastYearFrom" | "accrual">):
  NthLeaveYear | undefined =>
  wholeLastYearFrom == null ||
  wholeLastYearFrom === "off" ||
  accrual === "monthly"
    ? undefined
    : wholeLastYearFrom;

/** Whether leavers get the whole last Leave year, as a cell and a Change say it. */
export const wholeLastYearText = (from: WholeLastYearFrom) =>
  from === "off"
    ? "Leavers get a share of the last Leave year"
    : from === "first"
      ? "Leavers get the whole last Leave year"
      : `Leavers get the whole last Leave year from their ${from} Leave year`;

/** The fields of the form that sets a Policy's Timesheet. */
export const timesheetFields = ["timesheet", "timesheetFrom"] as const;

/** What a Type counted `how` says of a Leave year's settings sent with it. */
const yearlySettingsRefused = (how: string) =>
  `A Type counted ${how} has no Steps, Accrual, Waiting period, Carry-over, Protected days or Scheduling rules of its own`;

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
  carryOverCapCalendarDays: `Give the most days carried over in whole calendar days, from 1 to ${mostAllowance}`,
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
  rollingRuns: "Choose from the first day taken, or back from each day taken",
  steps: "List each Step’s Length of service and Allowance",
  stepMonths: `1 month to ${mostStepYears} years`,
  stepsCountFrom: "Choose which Leave year a Step counts from",
  accrual: "Choose upfront or monthly",
  canBeTaken: "Choose as it’s earned, or from the next Leave year",
  carryOverTooSmall:
    "Leave that can be taken only from the next Leave year needs a Carry-over with no limit, lasting at least 12 months or for good, so that none is lost before there’s been a year to take it",
  waitingPeriod: "Choose none, months, weeks or days",
  waitingPeriodVariant: "Choose what happens during the Waiting period",
  arrivalUnit: "Choose weeks, Working days, calendar days or hours",
  unit: "Choose days or hours",
  leaveYearUnit: "Choose days, hours or calendar days",
  dayCount: "Choose which days count",
  restDay: "Choose the weekly rest day",
  wholeFirstYearMonthly:
    "Joiners get the whole first Leave year only where the Allowance is given upfront, not monthly",
  firstYearByMonthMonthly:
    "Joiners get an amount for each full month only where the Allowance is given upfront, not monthly",
  firstYearChoice:
    "Choose a share, the whole, or an amount for each full month",
  firstYearMost: "Give at least the amount for one month",
  firstYearMonthDays: `Give whole or half days, more than 0 and up to ${mostAllowance}`,
  firstYearMonthHours: `Give whole hours and minutes, more than 0 and up to ${mostAllowance * 24}h`,
  firstYearMonthCalendarDays: `Give whole calendar days, more than 0 and up to ${mostAllowance}`,
  wholeLastYearFrom: "Choose off, or the first, second or third Leave year",
  wholeLastYearMonthly:
    "Leavers get the whole last Leave year only where the Allowance is given upfront, not monthly",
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
  day: `Give a day from 1 to ${mostLeaveYearDay}`,
  month: "Choose a month",
  leaveYearFrom:
    "Choose the same day for everyone, or each Worker’s Start date",
  monthsAfterStart: "Choose the Start date, or 1 to 11 months after it",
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

/**
 * A Policy's address, by its layer: `/policies/default`,
 * `/policies/<country>` or `/policies/<country>/<account id>`, or for a
 * Region `/policies/<country>/regions/<region>` or
 * `/policies/<country>/regions/<region>/<account id>`.
 */
export const policyHref = ({ country, region, accountId }: LayerAddress) =>
  country === null
    ? "/policies/default"
    : [
        "/policies",
        country,
        ...(region === null ? [] : ["regions", region]),
        ...(accountId === null ? [] : [accountId]),
      ].join("/");

/** The page that sets up, in one go, the Policy at a layer below the Default's. */
export const policySetupHref = (layer: LayerAddress<string>) =>
  policyHref(layer as LayerAddress).replace("/policies/", "/policies/set-up/");

/**
 * A Policy's name, as its layer gives it, Policies having none of their
 * own: "Default", the Country's or the Region's name, or "Acme in
 * the Netherlands" or "Acme in California".
 */
export function policyName(
  { country, region, accountId }: LayerAddress,
  accountName?: string | null,
) {
  if (country === null) return "Default";
  const place =
    region !== null
      ? regionName(region)
      : isCountry(country)
        ? countryName(country)
        : country;
  if (accountId === null) return place;
  return `${accountName ?? "Unknown Account"} in ${inText(place)}`;
}
