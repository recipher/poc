/**
 * Scheduling rules (ADR 0099, ADR 0100): the rules a Policy gives a Type
 * counted per Leave year about when and in what shape its Leave is taken,
 * how each is worded, and what the Worker's Standing Time off makes of
 * them, worked out when read. None ever refuses Time off. Pure and
 * client-safe: today is always an argument.
 */
import { blocksOf } from "./blocks.ts";
import { dayMonthText, partsOf, shortDayText } from "./days.ts";
import { daysText, shownDays, weeksText } from "./policies.ts";
import type { StandingState, TimeOffSpan } from "./time-off.ts";
import type { WorkingCalendar } from "./working-days.ts";
import { patternOn } from "./working-patterns.ts";

/** What a Scheduling rule's length is counted in, whatever the Type's Unit. */
export const ruleLengthUnits = ["days", "weeks"] as const;
export type RuleLengthUnit = (typeof ruleLengthUnits)[number];

/**
 * A Scheduling rule's length: whole and half days, a day a Working day
 * of a Block, or whole weeks, a week as many days as the Worker works one.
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

/** The Limits on a Block this effort ships, as the dialog offers them. */
export const blockLimitKinds = ["mostInOneBlock", "shortestBlock"] as const;
export type BlockLimitKind = (typeof blockLimitKinds)[number];

/**
 * A Scheduling rule: so far, the Limits on one Block, the most in it or
 * the fewest. Each later kind is one more variant.
 */
export type SchedulingRule =
  | { kind: "mostInOneBlock"; length: RuleLength }
  | { kind: "shortestBlock"; length: RuleLength };

/** A kind of Scheduling rule, as `policy_type_scheduling_rules.kind` stores it. */
export type SchedulingRuleKind = SchedulingRule["kind"];

/** Each kind's name, as the dialog's select says it. */
export const ruleKindNames = {
  mostInOneBlock: "Most in one Block",
  shortestBlock: "Shortest Block",
} as const satisfies Record<SchedulingRule["kind"], string>;

/** Whether `value` is a kind of Scheduling rule. */
export const isRuleKind = (value: unknown): value is SchedulingRule["kind"] =>
  blockLimitKinds.includes(value as BlockLimitKind);

/** A length as the pages say it: "4 weeks", "1 week", "2.5 days". */
export const ruleLengthText = ({ amount, unit }: RuleLength) =>
  unit === "weeks" ? weeksText(amount) : daysText(amount);

/**
 * A rule as its card sentence, the one wording the Policy page, the
 * Balance card, the warnings and the Tools share: "At most 4 weeks in one
 * Block", "At least 1 week in one Block". It never says whose rule it is.
 */
export function ruleText(rule: SchedulingRule) {
  switch (rule.kind) {
    case "mostInOneBlock":
      return `At most ${ruleLengthText(rule.length)} in one Block`;
    case "shortestBlock":
      return `At least ${ruleLengthText(rule.length)} in one Block`;
  }
}

/** Whether `length` is one a rule may have: whole or half days, or whole weeks, more than none. */
export const isRuleLength = ({ amount, unit }: RuleLength) =>
  (ruleLengthUnits as readonly string[]).includes(unit) &&
  Number.isFinite(amount) &&
  amount > 0 &&
  amount <= mostRuleLength[unit] &&
  Number.isInteger(unit === "weeks" ? amount : amount * 2);

/** Why a list of rules can't be saved. */
export type RulesProblem = "length" | "duplicate";

/**
 * What's wrong with `rules`, if anything: a length that's none, 0, past a
 * year, or a fractional week, or a second Limit of a kind there may be
 * only one of. Contradictions between rules are never a problem.
 */
export function rulesProblem(
  rules: readonly SchedulingRule[],
): RulesProblem | undefined {
  if (rules.some(({ length }) => !isRuleLength(length))) return "length";
  const kinds = rules.map(({ kind }) => kind);
  if (new Set(kinds).size !== kinds.length) return "duplicate";
  return undefined;
}

/** What each problem says, under the dialog's rules. */
export const rulesProblemText = {
  length: `Give each rule a length: whole or half days from 0.5 to ${mostRuleLength.days}, or whole weeks from 1 to ${mostRuleLength.weeks}`,
  duplicate: "A Type has one Most in one Block and one Shortest Block at most",
} as const satisfies Record<RulesProblem, string>;

/** A length in days, at five days a week, to compare one in another unit. */
const roughDays = ({ amount, unit }: RuleLength) =>
  unit === "weeks" ? amount * 5 : amount;

/**
 * Where `rules` contradict each other, in amber notes the dialog draws,
 * never a refusal: a shortest Block longer than the most in one Block
 * (lengths in different units compared at five days a week).
 */
export function contradictionsOf(rules: readonly SchedulingRule[]): string[] {
  const most = rules.find(({ kind }) => kind === "mostInOneBlock");
  const shortest = rules.find(({ kind }) => kind === "shortestBlock");
  if (!most || !shortest) return [];
  const longer =
    most.length.unit === shortest.length.unit
      ? shortest.length.amount > most.length.amount
      : roughDays(shortest.length) > roughDays(most.length);
  return longer
    ? [
        `The shortest Block, ${ruleLengthText(shortest.length)}, is longer than the most in one Block, ${ruleLengthText(most.length)}: every Block breaks one of them.`,
      ]
    : [];
}

/**
 * The days a week the Worker works on `date`: their Working pattern's
 * worked days averaged across its cycle, or their Working week's days.
 */
export function daysAWeekOn(calendar: WorkingCalendar, date: string) {
  const pattern = patternOn(calendar.patterns ?? [], date);
  const days = pattern
    ? pattern.minutes.filter((length) => length > 0).length / pattern.weeks
    : calendar.workingWeek.length;
  // A Worker who works no day a week is taken as working five.
  return days > 0 ? days : 5;
}

/** `length` in a Worker's days, at `daysAWeek`. */
const inDays = ({ amount, unit }: RuleLength, daysAWeek: number) =>
  unit === "weeks" ? amount * daysAWeek : amount;

/** Tolerance for comparing days worked out from an averaged week. */
const epsilon = 1e-9;

/**
 * `days` of a Block as a rule in `unit` says them: "17 days", or in weeks
 * of `daysAWeek` days "4 weeks and 1 day", "3 weeks", "2.5 days".
 */
function blockLengthText(
  days: number,
  unit: RuleLengthUnit,
  daysAWeek: number,
) {
  if (unit === "days") return daysText(days);
  const weeks = Math.floor(days / daysAWeek + epsilon);
  const rest = shownDays(days - weeks * daysAWeek);
  if (weeks === 0) return daysText(rest);
  return rest <= 0
    ? weeksText(weeks)
    : `${weeksText(weeks)} and ${daysText(rest)}`;
}

/**
 * Dates from `firstDay` to `lastDay` in short: "4 Aug", "4–29 Aug", "28
 * Jul – 4 Aug", or across a year "28 Dec 2026 – 4 Jan 2027".
 */
export function datesText(firstDay: string, lastDay: string) {
  if (firstDay === lastDay) return dayMonthText(firstDay);
  const first = partsOf(firstDay);
  const last = partsOf(lastDay);
  if (first.year !== last.year) {
    return `${shortDayText(firstDay)} – ${shortDayText(lastDay)}`;
  }
  if (first.month !== last.month) {
    return `${dayMonthText(firstDay)} – ${dayMonthText(lastDay)}`;
  }
  return `${first.day}–${dayMonthText(lastDay)}`;
}

/** A piece of a Type's Standing Time off, as the rules judge it. */
export interface SchedulingPiece extends TimeOffSpan {
  id: string;
  state: StandingState;
}

/**
 * A Limit the Worker's Standing Time off breaks: the rule, the Block that
 * breaks it, the pieces it's made of, whether it's agreed (every piece
 * Approved) or broken (any Requested or Recorded), and its line, as the
 * card and the Time off's dialog say it.
 */
export interface BrokenLimit {
  rule: SchedulingRule;
  firstDay: string;
  lastDay: string;
  timeOffIds: string[];
  agreed: boolean;
  line: string;
}

/** What an agreed Limit adds to its line. */
export const agreedText = "agreed when it was approved";

/**
 * Each Limit of `rules` that the Blocks of `pieces`, one Type's Standing
 * Time off, break, by the Worker's Working days in `calendar`, earliest
 * Block first: one longer than the most in one Block, one shorter than
 * the shortest. A Block's length is its Working days, a Half day counting
 * half; in weeks, as many days as the Worker works a week by the Working
 * pattern in force on its first day. A Block of no Working day breaks
 * nothing.
 */
export function brokenLimitsOf({
  rules,
  pieces,
  calendar,
}: {
  rules: readonly SchedulingRule[];
  pieces: readonly SchedulingPiece[];
  calendar: WorkingCalendar;
}): BrokenLimit[] {
  if (rules.length === 0 || pieces.length === 0) return [];
  return blocksOf(pieces, calendar).flatMap((block) => {
    if (block.days <= 0) return [];
    const daysAWeek = daysAWeekOn(calendar, block.firstDay);
    const inBlock = pieces.filter(
      ({ firstDay, lastDay }) =>
        firstDay <= block.lastDay && lastDay >= block.firstDay,
    );
    const agreed = inBlock.every(({ state }) => state === "approved");
    return rules.flatMap((rule): BrokenLimit[] => {
      const limit = inDays(rule.length, daysAWeek);
      const broken =
        rule.kind === "mostInOneBlock"
          ? block.days > limit + epsilon
          : block.days < limit - epsilon;
      if (!broken) return [];
      const length = blockLengthText(block.days, rule.length.unit, daysAWeek);
      const than = rule.kind === "mostInOneBlock" ? "more" : "less";
      return [
        {
          rule,
          firstDay: block.firstDay,
          lastDay: block.lastDay,
          timeOffIds: inBlock.map(({ id }) => id),
          agreed,
          line: `${datesText(block.firstDay, block.lastDay)} is ${length} in one Block, ${than} than ${ruleLengthText(rule.length)}${agreed ? `, ${agreedText}` : ""}`,
        },
      ];
    });
  });
}

/** A piece of Standing Time off of any Type, open with no last day. */
export type StandingPieceOfType = Omit<SchedulingPiece, "lastDay"> & {
  typeId: string;
  lastDay: string | null;
};

/**
 * The pieces of `pieces` of the Type `typeId`, as the rules judge them:
 * an open piece runs to `today`, or its first day if later.
 */
export const piecesOfType = (
  pieces: readonly StandingPieceOfType[],
  typeId: string,
  today: string,
): SchedulingPiece[] =>
  pieces
    .filter((piece) => piece.typeId === typeId)
    .map(({ id, state, firstDay, lastDay, startsAfternoon, endsMorning }) => ({
      id,
      state,
      firstDay,
      lastDay: lastDay ?? (today > firstDay ? today : firstDay),
      startsAfternoon,
      endsMorning,
    }));

/** A broken Limit of one Type's Scheduling rules. */
export type TypeBrokenLimit = BrokenLimit & { typeId: string };

/**
 * The broken Limits of each of `types` with Scheduling rules, by the
 * Worker's Standing Time off `pieces` of any Type and their Working days
 * in `calendar`, whose Blocks have a day from `from` to `to`, a Leave
 * year's: one running across its end shows in both years. An open piece
 * runs to `today`, or its first day if later.
 */
export function brokenLimitsIn({
  types,
  pieces,
  calendar,
  from,
  to,
  today,
}: {
  types: readonly { typeId: string; rules: readonly SchedulingRule[] }[];
  pieces: readonly StandingPieceOfType[];
  calendar: WorkingCalendar;
  from: string;
  to: string;
  today: string;
}): TypeBrokenLimit[] {
  return types.flatMap(({ typeId, rules }) =>
    brokenLimitsOf({
      rules,
      pieces: piecesOfType(pieces, typeId, today),
      calendar,
    })
      .filter(({ firstDay, lastDay }) => firstDay <= to && lastDay >= from)
      .map((limit) => ({ ...limit, typeId })),
  );
}

/** The id a proposal goes by among the pieces it's judged with. */
const proposedId = "proposed";

/**
 * The Limits of `rules` that `proposed`, a booking not yet made of one
 * Type, would break, as the warnings say them: judged on the Block it
 * makes with `pieces`, the Type's Standing Time off around it, so a
 * booking touching an existing Block is judged on the whole Block. Only
 * the Limits its own Block breaks, and never agreed, as nothing new is.
 */
export function proposedLimitsOf({
  rules,
  pieces,
  proposed,
  calendar,
}: {
  rules: readonly SchedulingRule[];
  pieces: readonly SchedulingPiece[];
  proposed: TimeOffSpan;
  calendar: WorkingCalendar;
}): string[] {
  return brokenLimitsOf({
    rules,
    pieces: [...pieces, { ...proposed, id: proposedId, state: "requested" }],
    calendar,
  })
    .filter(({ timeOffIds }) => timeOffIds.includes(proposedId))
    .map(({ line }) => line);
}
