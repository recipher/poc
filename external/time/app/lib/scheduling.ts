/**
 * Scheduling rules (ADR 0099, ADR 0100): the rules a Policy gives a Type
 * counted per Leave year about when and in what shape its Leave is taken,
 * how each is worded, and what the Worker's Standing Time off makes of
 * them, worked out when read. None ever refuses Time off. Pure and
 * client-safe: today is always an argument.
 */
import { blocksOf } from "./blocks.ts";
import {
  addDays,
  addMonths,
  dayMonthText,
  dayNumber,
  partsOf,
  shortDayText,
} from "./days.ts";
import { daysText, shownDays, weeksText } from "./policies.ts";
import type { StandingState, TimeOffSpan } from "./time-off.ts";
import type { WorkingCalendar } from "./working-days.ts";
import { dayOf } from "./working-days.ts";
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
 * A Scheduling rule: so far, the Limits on one Block, the most in it or
 * the fewest, and notice, not tied to any Requirement. Each later kind is
 * one more variant.
 */
export type SchedulingRule =
  | { kind: "mostInOneBlock"; length: RuleLength }
  | { kind: "shortestBlock"; length: RuleLength }
  | { kind: "notice"; length: NoticeLength };

/** A unit any rule's length may be in, as `length_unit` stores it. */
export type SchedulingRuleUnit = SchedulingRule["length"]["unit"];

/** A kind of Scheduling rule, as `policy_type_scheduling_rules.kind` stores it. */
export type SchedulingRuleKind = SchedulingRule["kind"];

/** Each kind's name, as the dialog's select says it. */
export const ruleKindNames = {
  mostInOneBlock: "Most in one Block",
  shortestBlock: "Shortest Block",
  notice: "Notice",
} as const satisfies Record<SchedulingRule["kind"], string>;

/** Whether `value` is a kind of Scheduling rule. */
export const isRuleKind = (value: unknown): value is SchedulingRule["kind"] =>
  (limitKinds as readonly unknown[]).includes(value);

/** Notice as the pages say it: "1 month’s", "3 months’", "10 days’". */
const noticeText = ({ amount, unit }: NoticeLength) => {
  const one = unit.slice(0, -1);
  return amount === 1 ? `1 ${one}’s` : `${amount} ${unit}’`;
};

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
    case "notice":
      return `${noticeText(rule.length)} notice`;
  }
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
  if (rules.some((rule) => !hasRuleLength(rule))) return "length";
  const kinds = rules.map(({ kind }) => kind);
  if (new Set(kinds).size !== kinds.length) return "duplicate";
  return undefined;
}

/** What each problem says, under the dialog's rules. */
export const rulesProblemText = {
  length: `Give each rule a length: whole or half days from 0.5 to ${mostRuleLength.days}, or whole weeks from 1 to ${mostRuleLength.weeks}; notice in whole days, weeks, or months from 1 to ${mostNoticeLength.months}`,
  duplicate:
    "A Type has one Most in one Block, one Shortest Block and one Notice at most",
} as const satisfies Record<RulesProblem, string>;

/** A Limit on a Block. */
type BlockLimit = Extract<SchedulingRule, { kind: BlockLimitKind }>;

/** Whether a rule is a Limit on a Block, of `kind` if given. */
const isBlockLimit =
  (kind?: BlockLimitKind) =>
  (rule: SchedulingRule): rule is BlockLimit =>
    kind === undefined
      ? (blockLimitKinds as readonly string[]).includes(rule.kind)
      : rule.kind === kind;

/** A length in days, at five days a week, to compare one in another unit. */
const roughDays = ({ amount, unit }: RuleLength) =>
  unit === "weeks" ? amount * 5 : amount;

/**
 * Where `rules` contradict each other, in amber notes the dialog draws,
 * never a refusal: a shortest Block longer than the most in one Block
 * (lengths in different units compared at five days a week).
 */
export function contradictionsOf(rules: readonly SchedulingRule[]): string[] {
  const most = rules.find(isBlockLimit("mostInOneBlock"));
  const shortest = rules.find(isBlockLimit("shortestBlock"));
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
  const notice = rules.find(
    (rule): rule is NoticeRule => rule.kind === "notice",
  );
  return [
    ...blockLimitsOf(rules.filter(isBlockLimit()), pieces, calendar),
    ...(notice ? noticeLimitsOf(notice, pieces, calendar) : []),
  ].sort((a, b) => a.firstDay.localeCompare(b.firstDay));
}

/** The Limits on a Block in `rules` that the Blocks of `pieces` break. */
function blockLimitsOf(
  rules: readonly BlockLimit[],
  pieces: readonly SchedulingPiece[],
  calendar: WorkingCalendar,
): BrokenLimit[] {
  if (rules.length === 0) return [];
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

/** A notice Limit. */
type NoticeRule = Extract<SchedulingRule, { kind: "notice" }>;

/** The earliest first day `notice` allows days given on `givenOn`. */
function earliestFor(givenOn: string, { amount, unit }: NoticeLength) {
  switch (unit) {
    case "days":
      return addDays(givenOn, amount);
    case "weeks":
      return addDays(givenOn, 7 * amount);
    case "months":
      return addMonths(givenOn, amount);
  }
}

/**
 * How far ahead of `firstDay` days given on `givenOn` were, as notice in
 * `unit` says it: "8 days" in days; otherwise "5 days", "3 weeks", "3
 * weeks and 5 days", and in months, once a month or more, "2 months and
 * 19 days".
 */
function aheadText(givenOn: string, firstDay: string, unit: NoticeLengthUnit) {
  const gap = dayNumber(firstDay) - dayNumber(givenOn);
  if (unit === "months") {
    let months = 0;
    while (addMonths(givenOn, months + 1) <= firstDay) months++;
    if (months > 0) {
      const rest = dayNumber(firstDay) - dayNumber(addMonths(givenOn, months));
      const said = `${months} ${months === 1 ? "month" : "months"}`;
      return rest === 0 ? said : `${said} and ${daysText(rest)}`;
    }
  }
  if (unit === "days" || gap < 7) return daysText(gap);
  const weeks = Math.floor(gap / 7);
  const rest = gap - weeks * 7;
  return rest === 0
    ? weeksText(weeks)
    : `${weeksText(weeks)} and ${daysText(rest)}`;
}

/**
 * The Working days of `piece` from `firstDay` to `lastDay`: the first and
 * last, each run of them, and how many, a Half day at the piece's ends
 * counting half. None when there's no Working day.
 */
function workingDaysIn(
  piece: TimeOffSpan,
  firstDay: string,
  lastDay: string,
  calendar: WorkingCalendar,
) {
  const runs: { firstDay: string; lastDay: string }[] = [];
  let days = 0;
  let last: string | undefined;
  for (let day = firstDay; day <= lastDay; day = addDays(day, 1)) {
    if (dayOf(calendar, day).kind !== "working") continue;
    days +=
      1 -
      (day === piece.firstDay && piece.startsAfternoon ? 0.5 : 0) -
      (day === piece.lastDay && piece.endsMorning ? 0.5 : 0);
    if (last !== undefined && runs.at(-1)!.lastDay === last) {
      runs.at(-1)!.lastDay = day;
    } else runs.push({ firstDay: day, lastDay: day });
    last = day;
  }
  return { runs, days };
}

/** Days as one group: "22–23 Jun", "5 Jun and 22–23 Jun". */
const groupText = (runs: readonly { firstDay: string; lastDay: string }[]) => {
  const said = runs.map(({ firstDay, lastDay }) =>
    datesText(firstDay, lastDay),
  );
  return said.length <= 1
    ? (said[0] ?? "")
    : `${said.slice(0, -1).join(", ")} and ${said.at(-1)}`;
};

/**
 * A group of a piece's days given on one day: its Working days, ignoring
 * the weekends and Holidays at its ends, which are judged from the first.
 */
interface Group {
  givenOn: string;
  runs: { firstDay: string; lastDay: string }[];
  days: number;
}

/** The groups of `piece`'s days given in `given`, by the day given. */
function groupsOf(
  piece: TimeOffSpan,
  given: readonly DaysGivenRun[],
  calendar: WorkingCalendar,
): Group[] {
  const byDay = new Map<string, Group>();
  for (const run of given) {
    const from = run.firstDay > piece.firstDay ? run.firstDay : piece.firstDay;
    const to =
      run.lastDay !== null && run.lastDay < piece.lastDay
        ? run.lastDay
        : piece.lastDay;
    const { runs, days } = workingDaysIn(piece, from, to, calendar);
    if (runs.length === 0) continue;
    const group = byDay.get(run.givenOn) ?? {
      givenOn: run.givenOn,
      runs: [],
      days: 0,
    };
    group.runs.push(...runs);
    group.days += days;
    byDay.set(run.givenOn, group);
  }
  return [...byDay.values()].map((group) => ({
    ...group,
    runs: group.runs.sort((a, b) => a.firstDay.localeCompare(b.firstDay)),
  }));
}

/**
 * Whether `group` breaks `notice`: given before its first day, too
 * little ahead of it. A group given on or after its first day is
 * backdated, and isn't judged.
 */
const breaksNotice = ({ givenOn, runs }: Group, notice: NoticeRule) => {
  const firstDay = runs[0]!.firstDay;
  return givenOn < firstDay && earliestFor(givenOn, notice.length) > firstDay;
};

/** What a group was asked for short of `notice`: "3 weeks ahead, less than 1 month’s notice". */
const shortText = ({ givenOn, runs }: Group, notice: NoticeRule) =>
  `${aheadText(givenOn, runs[0]!.firstDay, notice.length.unit)} ahead, less than ${ruleText(notice)}`;

/**
 * Each group of days given of `pieces` that breaks `notice`, judged from
 * the day given to the group's first Working day, in calendar time. A
 * piece without its days given isn't judged.
 */
function noticeLimitsOf(
  notice: NoticeRule,
  pieces: readonly SchedulingPiece[],
  calendar: WorkingCalendar,
): BrokenLimit[] {
  return pieces.flatMap((piece) =>
    groupsOf(piece, piece.given ?? [], calendar)
      .filter((group) => breaksNotice(group, notice))
      .map((group) => {
        const agreed = piece.state === "approved";
        return {
          rule: notice,
          firstDay: group.runs[0]!.firstDay,
          lastDay: group.runs.at(-1)!.lastDay,
          timeOffIds: [piece.id],
          agreed,
          line: `${groupText(group.runs)} was asked for ${shortText(group, notice)}${agreed ? `, ${agreedText}` : ""}`,
        };
      }),
  );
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
        lastDay: lastDay ?? (today > firstDay ? today : firstDay),
        startsAfternoon,
        endsMorning,
        ...(given && { given }),
      }),
    );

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
 * Type, or a change of the dates of the piece `replacing`, would break, as
 * the warnings say them: judged on the Block it makes with `pieces`, the
 * Type's Standing Time off around it, so a booking touching an existing
 * Block is judged on the whole Block. Only the Limits its own Block
 * breaks, and never agreed, as nothing new is. Notice is judged from
 * `today` for the days it gives: all of a booking's, and only those a
 * change adds, so giving days back never breaks it. Days given on or
 * after their first day are backdated, and aren't judged for notice.
 */
export function proposedLimitsOf({
  rules,
  pieces,
  proposed,
  replacing,
  calendar,
  today,
}: {
  rules: readonly SchedulingRule[];
  pieces: readonly SchedulingPiece[];
  proposed: TimeOffSpan;
  /** The id of the piece whose dates `proposed` changes, if it does. */
  replacing?: string;
  calendar: WorkingCalendar;
  today: string;
}): string[] {
  const was = pieces.find(({ id }) => id === replacing);
  const blocks = brokenLimitsOf({
    rules: rules.filter(isBlockLimit()),
    pieces: [
      ...pieces.filter(({ id }) => id !== replacing),
      { ...proposed, id: proposedId, state: "requested" },
    ],
    calendar,
  })
    .filter(({ timeOffIds }) => timeOffIds.includes(proposedId))
    .map(({ line }) => line);
  const notice = rules.find(
    (rule): rule is NoticeRule => rule.kind === "notice",
  );
  if (!notice) return blocks;
  // The days it gives today: a change's beyond the dates it had.
  const added: DaysGivenRun[] = was
    ? [
        ...(proposed.firstDay < was.firstDay
          ? [
              {
                firstDay: proposed.firstDay,
                lastDay: addDays(was.firstDay, -1),
                givenOn: today,
              },
            ]
          : []),
        ...(proposed.lastDay > was.lastDay
          ? [
              {
                firstDay: addDays(was.lastDay, 1),
                lastDay: proposed.lastDay,
                givenOn: today,
              },
            ]
          : []),
      ]
    : [{ ...proposed, givenOn: today }];
  const group = groupsOf(proposed, added, calendar)[0];
  if (!group || !breaksNotice(group, notice)) return blocks;
  const dates = groupText(group.runs);
  return [
    ...blocks,
    was
      ? `The ${daysText(group.days)} added, ${dates}, ${group.days === 1 ? "is" : "are"} asked for ${shortText(group, notice)}.`
      : `${dates} is asked for ${shortText(group, notice)}`,
  ];
}
