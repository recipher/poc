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
  datesText,
  dayNumber,
  shortDayText,
} from "./days.ts";
import {
  leaveYearBounds,
  leaveYearOn,
  type LeaveYearBounds,
} from "./leave-year.ts";
import { daysText, type LeaveYear, shownDays, weeksText } from "./policies.ts";
import type { StandingState, TimeOffSpan } from "./time-off.ts";
import { dayOf, type WorkingCalendar } from "./working-days.ts";
import {
  dayMonthName,
  isSeason,
  type Season,
  seasonDayText,
  seasonDays,
  seasonIn,
} from "./seasons.ts";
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
 * A Requirement: the Leave year's Standing Time off must include a Block
 * of at least `length`, inside its Season where it has one, or else
 * inside the Leave year itself. Its `id` stays the same across saves, so
 * that what's tied to it or told of it knows it again.
 */
export interface Requirement {
  kind: "requirement";
  id: string;
  length: RuleLength;
  season?: Season;
}

/**
 * A Scheduling rule: a Requirement, or a Limit: one on one Block, the
 * most in it or the fewest, or notice, not tied to any Requirement. Each
 * later kind is one more variant.
 */
export type SchedulingRule =
  | Requirement
  | { kind: "mostInOneBlock"; length: RuleLength }
  | { kind: "shortestBlock"; length: RuleLength }
  | { kind: "notice"; length: NoticeLength };

/** A unit any rule's length may be in, as `length_unit` stores it. */
export type SchedulingRuleUnit = SchedulingRule["length"]["unit"];

/** A Limit: a rule that's broken as soon as Standing Time off breaks it. */
export type LimitRule = Exclude<SchedulingRule, Requirement>;

/**
 * The rule of `kind` with `length`, and, a Requirement, `id` and its
 * `season` if it has one: as a row or a form gives its parts.
 */
export const schedulingRuleOf = (
  kind: SchedulingRuleKind,
  length: SchedulingRule["length"],
  id = "",
  season?: Season,
): SchedulingRule =>
  (kind === "requirement"
    ? { kind, id, length, ...(season && { season }) }
    : { kind, length }) as SchedulingRule;

/** Whether `rule` is a Requirement. */
export const isRequirement = (rule: SchedulingRule): rule is Requirement =>
  rule.kind === "requirement";

/** A kind of Scheduling rule, as `policy_type_scheduling_rules.kind` stores it. */
export type SchedulingRuleKind = SchedulingRule["kind"];

/** Each kind's name, as the dialog's select says it. */
export const ruleKindNames = {
  requirement: "Requirement",
  mostInOneBlock: "Most in one Block",
  shortestBlock: "Shortest Block",
  notice: "Notice",
} as const satisfies Record<SchedulingRule["kind"], string>;

/** Whether `value` is a kind of Scheduling rule. */
export const isRuleKind = (value: unknown): value is SchedulingRule["kind"] =>
  value === "requirement" || (limitKinds as readonly unknown[]).includes(value);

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
 * Balance card, the warnings and the Tools share: "1 week in one go",
 * "3 weeks in one go between 1 May and 30 Sep", "At most 4 weeks in one
 * Block", "At least 1 week in one Block". It never says whose rule it is.
 */
export function ruleText(rule: SchedulingRule) {
  switch (rule.kind) {
    case "requirement":
      return `${ruleLengthText(rule.length)} in one go${rule.season ? ` between ${dayMonthName(rule.season.from)} and ${dayMonthName(rule.season.to)}` : ""}`;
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
export type RulesProblem = "length" | "duplicate" | "requirement" | "season";

/**
 * What's wrong with `rules`, if anything: a length that's none, 0, past a
 * year, or a fractional week, or a second Limit of a kind there may be
 * only one of. Contradictions between rules are never a problem.
 */
export function rulesProblem(
  rules: readonly SchedulingRule[],
): RulesProblem | undefined {
  if (rules.some((rule) => !hasRuleLength(rule))) return "length";
  // Any number of Requirements; one Limit of each kind.
  const kinds = rules
    .filter((rule) => !isRequirement(rule))
    .map(({ kind }) => kind);
  if (new Set(kinds).size !== kinds.length) return "duplicate";
  const ids = rules.filter(isRequirement).map(({ id }) => id);
  if (ids.some((id) => id.trim() === "") || new Set(ids).size !== ids.length) {
    return "requirement";
  }
  if (
    rules.some(
      (rule) =>
        isRequirement(rule) &&
        rule.season !== undefined &&
        !isSeason(rule.season),
    )
  ) {
    return "season";
  }
  return undefined;
}

/** What each problem says, under the dialog's rules. */
export const rulesProblemText = {
  length: `Give each rule a length: whole or half days from 0.5 to ${mostRuleLength.days}, or whole weeks from 1 to ${mostRuleLength.weeks}; notice in whole days, weeks, or months from 1 to ${mostNoticeLength.months}`,
  duplicate:
    "A Type has one Most in one Block, one Shortest Block and one Notice at most",
  requirement: "Each Requirement needs an id of its own",
  season:
    "A Season runs from a day and month to another, shorter than a year, and never on 29 February",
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

/** Whether `length` is longer than `than`, at five days a week across units. */
const longerThan = (length: RuleLength, than: RuleLength) =>
  length.unit === than.unit
    ? length.amount > than.amount
    : roughDays(length) > roughDays(than);

/**
 * Where `rules` contradict each other, in amber notes the dialog draws,
 * never a refusal: a shortest Block longer than the most in one Block, a
 * Requirement longer than it (lengths in different units compared at
 * five days a week), or a Season shorter in calendar days than its Block
 * (a week seven of them, a day seven fifths).
 */
export function contradictionsOf(rules: readonly SchedulingRule[]): string[] {
  const seasons = rules
    .filter(isRequirement)
    .filter(
      (rule): rule is Requirement & { season: Season } =>
        rule.season !== undefined &&
        isSeason(rule.season) &&
        (rule.length.unit === "weeks"
          ? rule.length.amount * 7
          : (rule.length.amount * 7) / 5) > seasonDays(rule.season),
    )
    .map(
      (rule) =>
        `${ruleText(rule)} has a Season of ${daysText(seasonDays(rule.season))}, shorter than its Block: no Block can meet it.`,
    );
  return [...blockContradictionsOf(rules), ...seasons];
}

/** Where `rules` contradict the most in one Block. */
function blockContradictionsOf(rules: readonly SchedulingRule[]): string[] {
  const most = rules.find(isBlockLimit("mostInOneBlock"));
  const shortest = rules.find(isBlockLimit("shortestBlock"));
  if (!most) return [];
  return [
    ...(shortest && longerThan(shortest.length, most.length)
      ? [
          `The shortest Block, ${ruleLengthText(shortest.length)}, is longer than the most in one Block, ${ruleLengthText(most.length)}: every Block breaks one of them.`,
        ]
      : []),
    ...rules
      .filter(isRequirement)
      .filter(({ length }) => longerThan(length, most.length))
      .map(
        (requirement) =>
          `${ruleText(requirement)} is longer than the most in one Block, ${ruleLengthText(most.length)}: no Block can meet it without breaking that.`,
      ),
  ];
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
export const inDays = ({ amount, unit }: RuleLength, daysAWeek: number) =>
  unit === "weeks" ? amount * daysAWeek : amount;

/** Tolerance for comparing days worked out from an averaged week. */
export const epsilon = 1e-9;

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
  rule: LimitRule;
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

/** How a Requirement stands in a Leave year. */
export type RequirementState = "notYetBooked" | "booked" | "met" | "unmet";

/** What each state reads as, on the card. */
const requirementStateText = {
  notYetBooked: "not yet booked",
  booked: "booked",
  met: "met",
  unmet: "unmet",
} as const satisfies Record<RequirementState, string>;

/**
 * A Requirement that applies in a Leave year: how it stands, the Block
 * that books or meets it, its length there, cut down from the rule's
 * (`cutDownFrom`) where the Worker is employed for only part of the
 * year, with the sentence that says why (`madeUp`), and its line, as the
 * card says it.
 */
export interface AppliedRequirement {
  rule: Requirement;
  state: RequirementState;
  block?: { firstDay: string; lastDay: string };
  /** That Leave year's Season in dates, where the rule has one. */
  season?: { firstDay: string; lastDay: string };
  /**
   * The last day of the Leave year it's for, where that isn't the card's:
   * one whose Season runs past its year's end, on the next year's card.
   */
  forLeaveYearEnding?: string;
  length: RuleLength;
  cutDownFrom?: RuleLength;
  madeUp?: string;
  line: string;
}

/** A Requirement of one Type's Scheduling rules that applies. */
export type TypeRequirement = AppliedRequirement & { typeId: string };

/** A Worker's Start date and Leaving date, as the rules judge them. */
export interface RuleEmployment {
  startDate: string;
  leavingDate: string | null;
}

/**
 * `pieces` cut to the days from `from` to `to`, a cut end whole: what of
 * them falls inside.
 */
const piecesWithin = (
  pieces: readonly TimeOffSpan[],
  from: string,
  to: string,
): TimeOffSpan[] =>
  pieces.flatMap((piece) =>
    piece.lastDay < from || piece.firstDay > to
      ? []
      : [
          {
            firstDay: piece.firstDay < from ? from : piece.firstDay,
            lastDay: piece.lastDay > to ? to : piece.lastDay,
            startsAfternoon: piece.firstDay >= from && piece.startsAfternoon,
            endsMorning: piece.lastDay <= to && piece.endsMorning,
          },
        ],
  );

/** The Working days from `from` to `to`, inclusive. */
function workingDaysFrom(calendar: WorkingCalendar, from: string, to: string) {
  let days = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (dayOf(calendar, day).kind === "working") days += 1;
  }
  return days;
}

/**
 * Why a Requirement's length is cut down, in a sentence, as "How this
 * Entitlement is made up" says it.
 */
function cutDownText(
  rule: Requirement,
  length: RuleLength,
  bounds: LeaveYearBounds,
  from: string,
  to: string,
) {
  const start = from > bounds.start && `the Start date, ${shortDayText(from)}`;
  const leaving = to < bounds.end && `the Leaving date, ${shortDayText(to)}`;
  const cause = [start, leaving].filter(Boolean).join(", and ");
  const leaves = start && leaving ? "leave" : "leaves";
  const employed = dayNumber(to) - dayNumber(from) + 1;
  const of = dayNumber(bounds.end) - dayNumber(bounds.start) + 1;
  return `${cause[0]!.toUpperCase()}${cause.slice(1)}, ${leaves} ${employed} of the Leave year’s ${of} days, so ${ruleText(rule)} is cut down to ${ruleText({ ...rule, length })}, rounded down to the nearest half day.`;
}

/**
 * Each Requirement of `rules` that applies in the Leave year `bounds`,
 * and how it stands on `today`, by `pieces`, one Type's Standing Time
 * off, and the Worker's Working days in `calendar`. It's met by a Block
 * with enough of its days inside the year's Season, the one that opens
 * in it, whichever Leave year they count in; with no Season, inside the
 * Leave year. Only those days count, earliest Block first: a day a
 * Working day, a Half day half, a week as many days as the Worker works
 * one on the Block's first day. Until the Season closes (or the year
 * ends) it's booked once a Block would meet it, not yet booked before;
 * after, met or unmet.
 *
 * Where `employed` leaves only part of the year, its length is cut down
 * to that share of the year's days, in days, rounded down to the half
 * day, a week as many as the Worker works one on the first day employed.
 * It doesn't apply where that comes to nothing, or to more than the
 * Working days of its Season (or Leave year) between the Start date and
 * Leaving date. Nothing else, Accrual, Adjustments or Carry-over,
 * changes it.
 */
export function requirementsOf({
  rules,
  pieces,
  calendar,
  bounds,
  employed,
  today,
}: {
  rules: readonly SchedulingRule[];
  pieces: readonly TimeOffSpan[];
  calendar: WorkingCalendar;
  bounds: LeaveYearBounds;
  employed: RuleEmployment;
  today: string;
}): AppliedRequirement[] {
  const requirements = rules.filter(isRequirement);
  if (requirements.length === 0) return [];
  const from =
    employed.startDate > bounds.start ? employed.startDate : bounds.start;
  const to =
    employed.leavingDate !== null && employed.leavingDate < bounds.end
      ? employed.leavingDate
      : bounds.end;
  if (from > to) return [];
  const share =
    (dayNumber(to) - dayNumber(from) + 1) /
    (dayNumber(bounds.end) - dayNumber(bounds.start) + 1);
  const whole = blocksOf(pieces, calendar);
  // The parts of the Blocks inside `window`, each with its whole Block.
  const partsIn = (window: { firstDay: string; lastDay: string }) =>
    blocksOf(
      piecesWithin(pieces, window.firstDay, window.lastDay),
      calendar,
    ).map((part) => ({
      part,
      block: whole.find(
        ({ firstDay, lastDay }) =>
          firstDay <= part.firstDay && lastDay >= part.lastDay,
      )!,
    }));
  const inYear = partsIn({ firstDay: bounds.start, lastDay: bounds.end });
  return requirements.flatMap((rule): AppliedRequirement[] => {
    const season = rule.season && seasonIn(rule.season, bounds);
    const window = season ?? { firstDay: bounds.start, lastDay: bounds.end };
    // The Working days of its Season employed, or the Leave year's.
    const employedFrom =
      employed.startDate > window.firstDay
        ? employed.startDate
        : window.firstDay;
    const employedTo =
      employed.leavingDate !== null && employed.leavingDate < window.lastDay
        ? employed.leavingDate
        : window.lastDay;
    const working =
      employedFrom > employedTo
        ? 0
        : workingDaysFrom(calendar, employedFrom, employedTo);
    const parts = season ? partsIn(season) : inYear;
    const ended = today > window.lastDay;
    const cut =
      share < 1
        ? {
            amount:
              Math.floor(
                inDays(rule.length, daysAWeekOn(calendar, from)) * 2 * share +
                  epsilon,
              ) / 2,
            unit: "days" as const,
          }
        : undefined;
    const length = cut ?? rule.length;
    const needed = inDays(length, daysAWeekOn(calendar, from));
    if (needed <= 0 || needed > working + epsilon) return [];
    const meeting = parts.find(
      ({ part, block }) =>
        part.days + epsilon >=
        inDays(length, daysAWeekOn(calendar, block.firstDay)),
    )?.block;
    const state: RequirementState = meeting
      ? ended
        ? "met"
        : "booked"
      : ended
        ? "unmet"
        : "notYetBooked";
    const shown = { ...rule, length };
    return [
      {
        rule,
        state,
        ...(meeting && {
          block: { firstDay: meeting.firstDay, lastDay: meeting.lastDay },
        }),
        ...(season && { season }),
        length,
        ...(cut && {
          cutDownFrom: rule.length,
          madeUp: cutDownText(rule, length, bounds, from, to),
        }),
        line: `${ruleText(shown)}: ${requirementStateText[state]}${meeting ? `, ${datesText(meeting.firstDay, meeting.lastDay)}` : ""}`,
      },
    ];
  });
}

/**
 * The Requirements a Leave year's Balance card shows, by `pieces`, one
 * Type's Standing Time off, on `today`: the Leave year `bounds`'s own,
 * but for one whose Season, past the year's end, is still open, which
 * stays on the card of the year before's end instead, naming its year
 * ("For the Leave year to 31 Aug 2026: …"), until it closes.
 */
export function cardRequirementsOf({
  bounds,
  today,
  ...judging
}: {
  rules: readonly SchedulingRule[];
  pieces: readonly TimeOffSpan[];
  calendar: WorkingCalendar;
  bounds: LeaveYearBounds;
  employed: RuleEmployment;
  today: string;
}): AppliedRequirement[] {
  const before = {
    start: addMonths(bounds.start, -12),
    end: addDays(bounds.start, -1),
  };
  // Whether its year has ended and its Season hasn't closed.
  const carried = ({ season }: AppliedRequirement, { end }: LeaveYearBounds) =>
    season !== undefined && today > end && today <= season.lastDay;
  return [
    ...requirementsOf({ ...judging, bounds: before, today })
      .filter((requirement) => carried(requirement, before))
      .map((requirement) => ({
        ...requirement,
        forLeaveYearEnding: before.end,
        line: `For the Leave year to ${seasonDayText(before.end)}: ${requirement.line}`,
      })),
    ...requirementsOf({ ...judging, bounds, today }).filter(
      (requirement) => !carried(requirement, bounds),
    ),
  ];
}

/** The id a change's new dates go by among the pieces they're judged with. */
const changedId = "changed";

/**
 * What a booking or a change to one Type's Standing Time off `pieces`
 * does to its Requirements, in the Leave years it touches, on `leaveYear`
 * its Effective Policy starts: removing the piece `removing`, if any, and
 * adding `adding`, if any, judged with the Blocks they make. A Requirement
 * that wasn't met before and would be after, in a neutral line ("Meets 1
 * week in one go."), and one booked before and not after, in a warning
 * ("1 week in one go goes back to not yet booked."). Never a refusal.
 */
export function requirementChangesOf({
  rules,
  pieces,
  calendar,
  leaveYear,
  employed,
  today,
  removing,
  adding,
}: {
  rules: readonly SchedulingRule[];
  pieces: readonly SchedulingPiece[];
  calendar: WorkingCalendar;
  leaveYear: LeaveYear;
  employed: RuleEmployment;
  today: string;
  removing?: string;
  adding?: TimeOffSpan;
}): { meets: string[]; unbooks: string[] } {
  const meets = new Set<string>();
  const unbooks = new Set<string>();
  if (!rules.some(isRequirement)) return { meets: [], unbooks: [] };
  const removed = pieces.find(({ id }) => id === removing);
  const after: SchedulingPiece[] = [
    ...pieces.filter(({ id }) => id !== removing),
    ...(adding
      ? [{ ...adding, id: changedId, state: "requested" as const }]
      : []),
  ];
  // The years it touches, and the ones before, whose Seasons may run on
  // into them.
  const years = new Set(
    [removed, adding].flatMap((span) =>
      span
        ? [
            leaveYearOn(leaveYear, span.firstDay),
            leaveYearOn(leaveYear, span.lastDay),
          ].flatMap((year) => [year - 1, year])
        : [],
    ),
  );
  const met = (state: RequirementState) =>
    state === "booked" || state === "met";
  for (const year of [...years].sort()) {
    const judged = (judging: readonly SchedulingPiece[]) =>
      requirementsOf({
        rules,
        pieces: judging,
        calendar,
        bounds: leaveYearBounds(leaveYear, year),
        employed,
        today,
      });
    const was = judged(pieces);
    const now = judged(after);
    for (const before of was) {
      const then = now.find(({ rule }) => rule.id === before.rule.id);
      if (!then) continue;
      const shown = ruleText({ ...then.rule, length: then.length });
      if (!met(before.state) && met(then.state)) meets.add(`Meets ${shown}.`);
      if (before.state === "booked" && then.state === "notYetBooked") {
        unbooks.add(`${shown} goes back to not yet booked.`);
      }
    }
  }
  return { meets: [...meets], unbooks: [...unbooks] };
}
