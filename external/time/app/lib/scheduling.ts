/**
 * Scheduling rules (ADR 0099, ADR 0100): the rules a Policy gives a Type
 * counted per Leave year about when and in what shape its Leave is taken,
 * how each is worded and when a set of them makes sense, and the pieces of
 * Standing Time off they're judged on: Limits in `limits.ts`, Requirements
 * in `requirements.ts`. None ever refuses Time off. Pure and client-safe:
 * today is always an argument.
 */
import {
  type DayCount,
  dayCountOf,
  daysCountedAWeek,
  everyDayCounts,
} from "./day-counts.ts";
import {
  amountText,
  calendarDaysText,
  daysText,
  settingsCountedIn,
  type FullTimeWeek,
  type LeaveYearUnit,
  shownDays,
  type Type,
  type TypeSettings,
  type WaitingPeriod,
  waitingPeriodIn,
  weeksText,
} from "./policies.ts";
import { exampleWeekOf } from "./pro-rating.ts";
import {
  countsAsItsType,
  type StandingState,
  type TimeOffSpan,
} from "./time-off.ts";
import { byUnit } from "./unit-facts.ts";
import type { WorkingCalendar } from "./working-days.ts";
import { dayMonthName, isSeason, type Season, seasonDays } from "./seasons.ts";
import type { Steps } from "./steps.ts";
import { patternOn } from "./working-patterns.ts";

/** What a Scheduling rule's length is counted in, whatever the Type's Unit. */
export const ruleLengthUnits = ["days", "weeks"] as const;
export type RuleLengthUnit = (typeof ruleLengthUnits)[number];

/**
 * A Scheduling rule's length: whole and half days, a day a Working day
 * of a Block, or whole weeks, a week as many days as the Worker works one.
 * For a Type in calendar days, a day is one its Day count counts, and a week
 * as many as that counts in one (`daysAWeekOn`).
 */
export interface RuleLength {
  amount: number;
  unit: RuleLengthUnit;
}

/** The most a rule's length may be, by its unit: a year. */
export const mostRuleLength = {
  days: 366,
  weeks: 52,
} as const satisfies Record<RuleLengthUnit, number>;

/** What notice is counted in: calendar days, weeks or months. */
export const noticeLengthUnits = ["days", "weeks", "months"] as const;
export type NoticeLengthUnit = (typeof noticeLengthUnits)[number];

/**
 * Notice's length: whole calendar days, weeks of seven, or months,
 * counted as a Carry-over's expiry is.
 */
export interface NoticeLength {
  amount: number;
  unit: NoticeLengthUnit;
}

/** The most notice may be, by its unit: a year. */
export const mostNoticeLength = {
  days: 366,
  weeks: 52,
  months: 12,
} as const satisfies Record<NoticeLengthUnit, number>;

/** The Limits on a Block this effort ships, as the dialog offers them. */
export const blockLimitKinds = ["mostInOneBlock", "shortestBlock"] as const;
export type BlockLimitKind = (typeof blockLimitKinds)[number];

/** Every kind of Limit, as the dialog's select offers them. */
export const limitKinds = [...blockLimitKinds, "notice"] as const;

/**
 * A Requirement of a Block: the Leave year's Standing Time off must
 * include a Block of at least `length`, inside its Season where it has
 * one, or else inside the Leave year itself. Its `id` stays the same
 * across saves, so that what's tied to it or told of it knows it again.
 * Its `kind` is the stored name, from before a Requirement could be of a
 * total: it means a Block alone, and isn't renamed, as that would take an
 * expand and a contract (ADR 0012).
 */
export interface BlockRequirement {
  kind: "requirement";
  id: string;
  length: RuleLength;
  season?: Season;
}

/**
 * A Requirement of a total: the Leave year's Standing Time off must come
 * to at least `length`, in however many pieces. A Type has at most one,
 * with no Season and no notice tied to it. Its `id` is kept as a Block's.
 */
export interface TotalRequirement {
  kind: "total";
  id: string;
  length: RuleLength;
}

/** A Requirement: of a Block, or of a total. */
export type Requirement = BlockRequirement | TotalRequirement;

/** The kinds of Requirement, as the dialog's select offers them. */
export const requirementKinds = ["requirement", "total"] as const;

/**
 * A notice Limit: so much notice for the Time off it holds for. Tied to a
 * Requirement of a Block (`tiedTo`, the Requirement's id), it holds only
 * for the Time
 * off in the Block that meets that Requirement; untied, for the rest.
 */
export interface NoticeRule {
  kind: "notice";
  length: NoticeLength;
  tiedTo?: string;
}

/**
 * A Scheduling rule: a Requirement, of a Block or a total, or a Limit:
 * one on one Block, the most in it or the fewest, or notice, tied to a
 * Requirement of a Block or not. Each later kind is one more variant.
 */
export type SchedulingRule =
  | Requirement
  | { kind: "mostInOneBlock"; length: RuleLength }
  | { kind: "shortestBlock"; length: RuleLength }
  | NoticeRule;

/** A unit any rule's length may be in, as `length_unit` stores it. */
export type SchedulingRuleUnit = SchedulingRule["length"]["unit"];

/** A Limit: a rule that's broken as soon as Standing Time off breaks it. */
export type LimitRule = Exclude<SchedulingRule, Requirement>;

/**
 * The rule of `kind` with `length`, and, a Requirement, `id` and, one of
 * a Block, its `season` if it has one, or notice, the Requirement it's
 * `tiedTo` if
 * it's tied: as a row or a form gives its parts.
 */
export const schedulingRuleOf = (
  kind: SchedulingRuleKind,
  length: SchedulingRule["length"],
  id = "",
  season?: Season,
  tiedTo?: string,
): SchedulingRule =>
  (kind === "requirement"
    ? { kind, id, length, ...(season && { season }) }
    : kind === "total"
      ? { kind, id, length }
      : kind === "notice" && tiedTo !== undefined
        ? { kind, length, tiedTo }
        : { kind, length }) as SchedulingRule;

/** Whether `rule` is a notice Limit. */
export const isNotice = (rule: SchedulingRule): rule is NoticeRule =>
  rule.kind === "notice";

/** Whether `rule` is a Requirement of a Block. */
export const isBlockRequirement = (
  rule: SchedulingRule,
): rule is BlockRequirement => rule.kind === "requirement";

/** Whether `rule` is a Requirement of a total. */
export const isTotal = (rule: SchedulingRule): rule is TotalRequirement =>
  rule.kind === "total";

/** Whether `rule` is a Requirement, of a Block or of a total. */
export const isRequirement = (rule: SchedulingRule): rule is Requirement =>
  isBlockRequirement(rule) || isTotal(rule);

/** A kind of Scheduling rule, as `policy_type_scheduling_rules.kind` stores it. */
export type SchedulingRuleKind = SchedulingRule["kind"];

/** Each kind's name, as the dialog's select says it. */
export const ruleKindNames = {
  requirement: "Requirement",
  total: "Total",
  mostInOneBlock: "Most in one Block",
  shortestBlock: "Shortest Block",
  notice: "Notice",
} as const satisfies Record<SchedulingRule["kind"], string>;

/** Whether `value` is a kind of Scheduling rule. */
export const isRuleKind = (value: unknown): value is SchedulingRule["kind"] =>
  ([...requirementKinds, ...limitKinds] as readonly unknown[]).includes(value);

/** Notice as the pages say it: "1 month’s", "3 months’", "10 days’". */
const noticeText = ({ amount, unit }: NoticeLength) => {
  const one = unit.slice(0, -1);
  return amount === 1 ? `1 ${one}’s` : `${amount} ${unit}’`;
};

/**
 * A length as the pages say it, to two decimal places: "4 weeks", "1 week",
 * "2.5 days"; or outside them, where nothing else says the Type is
 * `inCalendarDays`, "12 calendar days".
 */
export const ruleLengthText = (
  { amount, unit }: RuleLength,
  inCalendarDays = false,
) =>
  unit === "weeks"
    ? weeksText(shownDays(amount))
    : inCalendarDays
      ? calendarDaysText(amount)
      : daysText(amount);

/** A Season as the pages say it: "between 1 May and 30 Sep". */
const betweenText = ({ from, to }: Season) =>
  `between ${dayMonthName(from)} and ${dayMonthName(to)}`;

/**
 * A rule as its card sentence, the one wording the Policy page, the
 * Balance card, the warnings and the Tools share: "1 week in one go",
 * "3 weeks in one go between 1 May and 30 Sep", "4 weeks in the Leave
 * year", "At most 4 weeks in one Block", "At least 1 week in one Block",
 * and notice among `rules`, the
 * list it's in: "3 months’ notice for the 3 weeks between 1 May and 30
 * Sep", tied to that Requirement, and "1 month’s notice otherwise", once
 * one is tied. It never says whose rule it is. The Tools and Events name the
 * days of a Type `inCalendarDays` (`ruleLengthText`).
 */
export function ruleText(
  rule: SchedulingRule,
  rules: readonly SchedulingRule[] = [],
  inCalendarDays = false,
) {
  const lengthText = (length: RuleLength) =>
    ruleLengthText(length, inCalendarDays);
  switch (rule.kind) {
    case "requirement":
      return `${lengthText(rule.length)} in one go${rule.season ? ` ${betweenText(rule.season)}` : ""}`;
    case "total":
      return `${lengthText(rule.length)} in the Leave year`;
    case "mostInOneBlock":
      return `At most ${lengthText(rule.length)} in one Block`;
    case "shortestBlock":
      return `At least ${lengthText(rule.length)} in one Block`;
    case "notice":
      return `${noticeText(rule.length)} notice${noticeForText(rule, rules, lengthText)}`;
  }
}

/**
 * What notice among `rules` holds for, as its sentence ends: " for the 3
 * weeks between 1 May and 30 Sep", " for the 1 week in one go", "
 * otherwise" once another is tied, or nothing.
 */
function noticeForText(
  notice: NoticeRule,
  rules: readonly SchedulingRule[],
  lengthText: (length: RuleLength) => string,
) {
  if (notice.tiedTo === undefined) {
    return rules.some((rule) => isNotice(rule) && rule.tiedTo !== undefined)
      ? " otherwise"
      : "";
  }
  const tied = rules
    .filter(isBlockRequirement)
    .find(({ id }) => id === notice.tiedTo);
  if (!tied) return "";
  return ` for the ${lengthText(tied.length)} ${tied.season ? betweenText(tied.season) : "in one go"}`;
}

/** Whether `length` is one a rule may have: whole or half days, or whole weeks, more than none. */
export const isRuleLength = ({ amount, unit }: RuleLength) =>
  (ruleLengthUnits as readonly string[]).includes(unit) &&
  Number.isFinite(amount) &&
  amount > 0 &&
  amount <= mostRuleLength[unit] &&
  Number.isInteger(unit === "weeks" ? amount : amount * 2);

/** Whether `length` is one notice may have: whole days, weeks or months, more than none, at most a year. */
export const isNoticeLength = ({ amount, unit }: NoticeLength) =>
  (noticeLengthUnits as readonly string[]).includes(unit) &&
  Number.isInteger(amount) &&
  amount > 0 &&
  amount <= mostNoticeLength[unit];

/** Whether `rule`'s length is one its kind may have. */
export const hasRuleLength = (rule: SchedulingRule) =>
  rule.kind === "notice"
    ? isNoticeLength(rule.length)
    : isRuleLength(rule.length);

/**
 * `rules` with every length in days whole, as a Type in calendar days, which
 * has no Half days, is saved with them: the least there may be rounds up, and
 * the most in one Block down, but never to none. Weeks and notice are whole
 * already.
 */
export const inWholeDays = (
  rules: readonly SchedulingRule[],
): SchedulingRule[] =>
  rules.map((rule) => {
    if (isNotice(rule) || rule.length.unit === "weeks") return rule;
    const { amount, unit } = rule.length;
    const whole =
      rule.kind === "mostInOneBlock"
        ? Math.max(1, Math.floor(amount))
        : Math.ceil(amount);
    return { ...rule, length: { amount: whole, unit } };
  });

/** Why a list of rules can't be saved. */
export type RulesProblem =
  "length" | "duplicate" | "requirement" | "season" | "tie";

/**
 * What's wrong with `rules`, if anything: a length that's none, 0, past a
 * year, or a fractional week, a second total or Limit of a kind there may
 * be only one of, or notice tied to a total. Contradictions between rules
 * are never a problem.
 */
export function rulesProblem(
  rules: readonly SchedulingRule[],
): RulesProblem | undefined {
  if (rules.some((rule) => !hasRuleLength(rule))) return "length";
  // Any number of Requirements of a Block; one total, and one Limit of
  // each kind, notice one untied and one tied to each of those.
  const kinds = rules
    .filter((rule) => !isBlockRequirement(rule))
    .map((rule) =>
      isNotice(rule) && rule.tiedTo !== undefined
        ? `notice for ${rule.tiedTo}`
        : rule.kind,
    );
  if (new Set(kinds).size !== kinds.length) return "duplicate";
  const ids = rules.filter(isRequirement).map(({ id }) => id);
  if (ids.some((id) => id.trim() === "") || new Set(ids).size !== ids.length) {
    return "requirement";
  }
  const blocks = rules.filter(isBlockRequirement);
  if (
    rules.some(
      (rule) =>
        isNotice(rule) &&
        rule.tiedTo !== undefined &&
        !blocks.some(({ id }) => id === rule.tiedTo),
    )
  ) {
    return "tie";
  }
  if (blocks.some(({ season }) => season !== undefined && !isSeason(season))) {
    return "season";
  }
  return undefined;
}

/**
 * `rules` without the notice tied to a Requirement that isn't among them:
 * removing a Requirement removes the notice tied to it. One tied to a total
 * stays, for `rulesProblem` to refuse.
 */
export const withoutOrphanedNotice = (
  rules: readonly SchedulingRule[],
): SchedulingRule[] =>
  rules.filter(
    (rule) =>
      !isNotice(rule) ||
      rule.tiedTo === undefined ||
      rules.some((other) => isRequirement(other) && other.id === rule.tiedTo),
  );

/** What each problem says, under the dialog's rules. */
export const rulesProblemText = {
  length: `Give each rule a length: whole or half days from 0.5 to ${mostRuleLength.days}, or whole weeks from 1 to ${mostRuleLength.weeks}; notice in whole days, weeks, or months from 1 to ${mostNoticeLength.months}`,
  duplicate:
    "A Type has one Total, one Most in one Block, one Shortest Block, one Notice for any Time off and one Notice for each Requirement at most",
  requirement: "Each Requirement needs an id of its own",
  season:
    "A Season runs from a day and month to another, shorter than a year, and never on 29 February",
  tie: "Tie each Notice to one of the Type’s Requirements in one go, or to any Time off",
} as const satisfies Record<RulesProblem, string>;

/** A Limit on a Block. */
export type BlockLimit = Extract<SchedulingRule, { kind: BlockLimitKind }>;

/** Whether a rule is a Limit on a Block, of `kind` if given. */
export const isBlockLimit =
  (kind?: BlockLimitKind) =>
  (rule: SchedulingRule): rule is BlockLimit =>
    kind === undefined
      ? (blockLimitKinds as readonly string[]).includes(rule.kind)
      : rule.kind === kind;

/** The days a week rules are compared at: five, or for a Type in calendar days those `dayCount` counts. */
const roughWeek = (dayCount: DayCount | undefined) =>
  dayCount ? daysCountedAWeek(dayCount) : 5;

/** Whether `length` is longer than `than`, at `daysAWeek` across units. */
const longerThan = (length: RuleLength, than: RuleLength, daysAWeek: number) =>
  length.unit === than.unit
    ? length.amount > than.amount
    : inDays(length, daysAWeek) > inDays(than, daysAWeek);

/**
 * Where `rules` contradict each other, in amber notes the dialog draws,
 * never a refusal: a shortest Block longer than the most in one Block, a
 * Requirement longer than it (lengths in different units compared at
 * five days a week), or a Season shorter in calendar days than its Block
 * (a week seven of them, a day seven fifths). For a Type in calendar days, a
 * week is instead the days its `dayCount` counts in one. A total is never
 * compared with a Block.
 */
export function contradictionsOf(
  rules: readonly SchedulingRule[],
  dayCount: DayCount | undefined,
): string[] {
  const daysAWeek = roughWeek(dayCount);
  const seasons = rules
    .filter(isBlockRequirement)
    .filter(
      (rule): rule is BlockRequirement & { season: Season } =>
        rule.season !== undefined &&
        isSeason(rule.season) &&
        (rule.length.unit === "weeks"
          ? rule.length.amount * 7
          : (rule.length.amount * 7) / daysAWeek) > seasonDays(rule.season),
    )
    .map(
      (rule) =>
        `${ruleText(rule, [], dayCount !== undefined)} has a Season of ${daysText(seasonDays(rule.season))}, shorter than its Block: no Block can meet it.`,
    );
  return [...blockContradictionsOf(rules, dayCount), ...seasons];
}

/** What a Type gives a Leave year in a Policy, to compare a total with. */
export interface GivenAllowance {
  /** Its own Allowance, before any Step, in `unit`: days, or minutes. */
  allowance: number;
  steps?: Steps | undefined;
  unit: LeaveYearUnit;
  /** Which days it counts, in calendar days. */
  dayCount?: DayCount | undefined;
  /** The Policy's Standard day, in minutes. */
  standardDay: number;
  /** The Full-time week it sets, if any. */
  fullTimeWeek: FullTimeWeek | null;
}

/**
 * An amber note, never a refusal, where the total in `rules` is more than
 * the Allowance its Policy gives, the lowest of them where it has Steps: a
 * week `exampleWeekOf` the Policy, or in calendar days the days it counts in
 * one.
 */
export function totalOverAllowanceOf(
  rules: readonly SchedulingRule[],
  {
    allowance,
    steps,
    unit,
    dayCount = everyDayCounts,
    standardDay,
    fullTimeWeek,
  }: GivenAllowance,
): string[] {
  const total = rules.find(isTotal);
  if (!total) return [];
  const lowest = Math.min(
    allowance,
    ...(steps?.list ?? []).map((step) => step.allowance),
  );
  const { week } = exampleWeekOf(fullTimeWeek, standardDay);
  const { length } = total;
  const asked =
    length.amount *
    byUnit(unit, {
      days: () => (length.unit === "weeks" ? week.days : 1),
      hours: () => (length.unit === "weeks" ? week.minutes : standardDay),
      calendarDays: () =>
        length.unit === "weeks" ? daysCountedAWeek(dayCount) : 1,
    });
  return asked > lowest + epsilon
    ? [
        `${ruleText(total, [], unit === "calendarDays")} is more than the ${steps ? "lowest " : ""}Allowance, ${amountText(lowest, unit)}.`,
      ]
    : [];
}

/** Where `rules` contradict the most in one Block. */
function blockContradictionsOf(
  rules: readonly SchedulingRule[],
  dayCount: DayCount | undefined,
): string[] {
  const daysAWeek = roughWeek(dayCount);
  const inCalendarDays = dayCount !== undefined;
  const most = rules.find(isBlockLimit("mostInOneBlock"));
  const shortest = rules.find(isBlockLimit("shortestBlock"));
  if (!most) return [];
  return [
    ...(shortest && longerThan(shortest.length, most.length, daysAWeek)
      ? [
          `The shortest Block, ${ruleLengthText(shortest.length, inCalendarDays)}, is longer than the most in one Block, ${ruleLengthText(most.length, inCalendarDays)}: every Block breaks one of them.`,
        ]
      : []),
    ...rules
      .filter(isBlockRequirement)
      .filter(({ length }) => longerThan(length, most.length, daysAWeek))
      .map(
        (requirement) =>
          `${ruleText(requirement, [], inCalendarDays)} is longer than the most in one Block, ${ruleLengthText(most.length, inCalendarDays)}: no Block can meet it without breaking that.`,
      ),
  ];
}

/**
 * The days in a rule's week on `date`: as many as the Worker works then,
 * their Working pattern's worked days averaged across its cycle, or their
 * Working week's days; or for a Type in calendar days, as many as its
 * `dayCount` counts in one, whatever they work.
 */
export function daysAWeekOn(
  calendar: WorkingCalendar,
  date: string,
  dayCount: DayCount | undefined,
) {
  if (dayCount) return daysCountedAWeek(dayCount);
  const pattern = patternOn(calendar.patterns ?? [], date);
  const days = pattern
    ? pattern.minutes.filter((length) => length > 0).length / pattern.weeks
    : calendar.workingWeek.length;
  // A Worker who works no day a week is taken as working five.
  return days > 0 ? days : 5;
}

/** `length` in a Worker's days, at `daysAWeek`. */
export const inDays = ({ amount, unit }: RuleLength, daysAWeek: number) =>
  unit === "weeks" ? amount * daysAWeek : amount;

/** Tolerance for comparing days worked out from an averaged week. */
export const epsilon = 1e-9;

/** A piece of a Type's Standing Time off, as the rules judge it. */
export interface SchedulingPiece extends TimeOffSpan {
  id: string;
  state: StandingState;
  /**
   * The runs of its days and the day each was given (ADR 0100), which
   * notice is judged from; a run with no last day runs to its end. A
   * piece without them isn't judged for notice.
   */
  given?: readonly DaysGivenRun[];
}

/** A run of a piece's days, all given on one day. */
export interface DaysGivenRun {
  firstDay: string;
  lastDay: string | null;
  givenOn: string;
}

/** A piece of Standing Time off of any Type, open with no last day. */
export type StandingPieceOfType = Omit<SchedulingPiece, "lastDay"> & {
  typeId: string;
  lastDay: string | null;
  arrivalId?: string | null;
  occasionId?: string | null;
};

/** `piece`'s last day: an open one's is `today`, or its first day if later. */
export const lastDayBy = (
  { firstDay, lastDay }: Pick<StandingPieceOfType, "firstDay" | "lastDay">,
  today: string,
) => lastDay ?? (today > firstDay ? today : firstDay);

/**
 * The pieces of `pieces` of the Type `typeId`, as the rules judge them:
 * an open piece runs to `today`, or its first day if later. Time off for an
 * Arrival or an Occasion is never judged by them, as it doesn't count per
 * Leave year whatever its Type does now.
 */
export const piecesOfType = (
  pieces: readonly StandingPieceOfType[],
  typeId: string,
  today: string,
): SchedulingPiece[] =>
  pieces
    .filter((piece) => piece.typeId === typeId && countsAsItsType(piece))
    .map(
      ({
        id,
        state,
        firstDay,
        lastDay,
        startsAfternoon,
        endsMorning,
        given,
      }) => ({
        id,
        state,
        firstDay,
        lastDay: lastDayBy({ firstDay, lastDay }, today),
        startsAfternoon,
        endsMorning,
        ...(given && { given }),
      }),
    );

/**
 * A Worker's Start date and Leaving date, as a Type's rules judge them,
 * with that Type's Waiting period, if it has one.
 */
export interface RuleEmployment {
  startDate: string;
  leavingDate: string | null;
  waitingPeriod?: WaitingPeriod | null;
}

/** A Type with Scheduling rules, as they hold for a Worker. */
export interface RuledType {
  typeId: string;
  typeName: string;
  rules: readonly SchedulingRule[];
  /** Which days its Blocks and rules are measured in, in calendar days: none in Working days. */
  dayCount: DayCount | undefined;
  /** What the Type's Requirements are cut down by. */
  employed: RuleEmployment;
}

/** Those of `types` with Scheduling rules (ADR 0099), for the Worker `employment` is of. */
export const ruledTypesOf = (
  types: readonly {
    type: Pick<Type, "id" | "name">;
    settings: Pick<TypeSettings, "counting">;
  }[],
  { startDate, leavingDate }: { startDate: string; leavingDate: string | null },
): RuledType[] =>
  types.flatMap(({ type, settings }) => {
    const { counting } = settings;
    return counting.per === "leaveYear" &&
      (counting.schedulingRules ?? []).length > 0
      ? [
          {
            typeId: type.id,
            typeName: type.name,
            rules: counting.schedulingRules!,
            dayCount: dayCountOf(settingsCountedIn(settings)),
            employed: {
              startDate,
              leavingDate,
              waitingPeriod: waitingPeriodIn(counting.waitingPeriod),
            },
          },
        ]
      : [];
  });
