/**
 * Requirements (ADR 0099, ADR 0100): how a Worker's Standing Time off
 * stands against the Requirements of a Type's Scheduling rules in a Leave
 * year, on the card and for new Time off or a change, worked out when
 * read. None ever refuses Time off. Pure and client-safe: today is always
 * an argument.
 */
import { employedFrom } from "./accrual.ts";
import { leavesOfYearText } from "./late-start-text.ts";
import { blocksOf } from "./blocks.ts";
import { datesText, dayNumber, type DaySpan, shortDayText } from "./days.ts";
import {
  type CutFrom,
  leaveYearAfter,
  leaveYearBefore,
  leaveYearHolding,
  leaveYearsBetween,
  leaveYearsHolding,
  type LeaveYearBounds,
  type WorkerLeaveYear,
  type WorkerLeaveYears,
} from "./leave-year.ts";
import {
  type BlockRequirement,
  daysAWeekOn,
  epsilon,
  inDays,
  isBlockRequirement,
  isRequirement,
  isTotal,
  type Requirement,
  type RuleEmployment,
  type RuleLength,
  ruleLengthText,
  ruleText,
  type SchedulingPiece,
  type SchedulingRule,
  type TotalRequirement,
} from "./scheduling.ts";
import { shownDays } from "./policies.ts";
import { seasonDatesText, seasonIn } from "./seasons.ts";
import type { TimeOffSpan } from "./time-off.ts";
import { type WorkingCalendar, workingDaysBetween } from "./working-days.ts";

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
 * A Requirement of a Block that applies in a Leave year: how it stands, the Block
 * that books or meets it, its length there, cut down from the rule's
 * (`cutDownFrom`) where the Worker is employed for only part of the
 * year, with the sentence that says why (`madeUp`), and its line, as the
 * card says it.
 */
export interface AppliedBlockRequirement {
  rule: BlockRequirement;
  state: RequirementState;
  block?: DaySpan;
  /** That Leave year's Season in dates, where the rule has one. */
  season?: DaySpan;
  /**
   * The last day of the Leave year it's for, where that isn't the card's:
   * one whose Season runs past its year's end, on the next year's card,
   * and that has none of its own.
   */
  forLeaveYearEnding?: string;
  /**
   * Whether the card shows it for another Leave year too, so its Season's
   * dates tell the two apart.
   */
  showsTwice?: true;
  length: RuleLength;
  cutDownFrom?: RuleLength;
  madeUp?: string;
  line: string;
}

/**
 * A Requirement of a total that applies in a Leave year: how it stands,
 * how much of `length` is booked and still to book there, exactly, both in
 * `length`'s unit, and the rest as a Requirement of a Block has it. One
 * partly booked is `notYetBooked` with some `booked`.
 */
export interface AppliedTotal {
  rule: TotalRequirement;
  state: RequirementState;
  length: RuleLength;
  cutDownFrom?: RuleLength;
  madeUp?: string;
  booked: number;
  toBook: number;
  line: string;
}

/** A Requirement that applies in a Leave year, of a Block or of a total. */
export type AppliedRequirement = AppliedBlockRequirement | AppliedTotal;

/** Whether `requirement` is of a Block, not a total. */
export const asksForBlock = <R extends AppliedRequirement>(
  requirement: R,
): requirement is Extract<R, { rule: BlockRequirement }> =>
  isBlockRequirement(requirement.rule);

/**
 * A Requirement of one Type's Scheduling rules that applies, and the first
 * day of the Leave year whose card it's on.
 */
export type TypeRequirement = AppliedRequirement & {
  typeId: string;
  onCardFrom: string;
};

/**
 * A Requirement as its line names it, at its length in its Leave year: as
 * its rule reads, or where the card shows it for two Leave years, with its
 * Season's dates: "2 weeks in one go, 1 May–31 Oct 2027".
 */
export const requirementText = ({
  rule,
  length,
  season,
  showsTwice,
}: Pick<
  AppliedBlockRequirement,
  "rule" | "length" | "season" | "showsTwice"
>) =>
  showsTwice && season
    ? `${ruleText({ kind: rule.kind, id: rule.id, length })}, ${seasonDatesText(season)}`
    : ruleText({ ...rule, length });

/** The line of a Requirement of a Block, as the card says it. */
const lineOf = (requirement: Omit<AppliedBlockRequirement, "line">) =>
  `${requirementText(requirement)}: ${requirementStateText[requirement.state]}${requirement.block ? `, ${datesText(requirement.block.firstDay, requirement.block.lastDay)}` : ""}`;

/**
 * How much of a total is booked and still to book, as the pages say it, for
 * `ruleLengthText` to word: to two decimal places that add up to it as
 * shown, what's booked never rounded up, so that some is always still to
 * book. Asked only of a total not all booked.
 */
export function shownProgressOf({
  length: { amount, unit },
  booked,
}: Pick<AppliedTotal, "length" | "booked">): {
  booked: RuleLength;
  toBook: RuleLength;
} {
  const all = shownDays(amount);
  const shown = Math.min(
    Math.floor(booked * 100 + epsilon) / 100,
    shownDays(all - 0.01),
  );
  return {
    booked: { amount: shown, unit },
    toBook: { amount: shownDays(all - shown), unit },
  };
}

/** The line of a total, as the card says it. */
function totalLineOf(total: Omit<AppliedTotal, "line">) {
  const shown = ruleText({ ...total.rule, length: total.length });
  if (total.state !== "notYetBooked" || total.booked <= 0) {
    return `${shown}: ${requirementStateText[total.state]}`;
  }
  const { booked, toBook } = shownProgressOf(total);
  return `${shown}: ${ruleLengthText(booked)} booked, ${toBook.amount} still to book`;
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

/**
 * Why a Requirement's length is cut down, in a sentence, as "How this
 * Entitlement is made up" says it.
 */
const cutDownText = (
  rule: Requirement,
  length: RuleLength,
  share: Parameters<typeof leavesOfYearText>[0],
) =>
  `${leavesOfYearText(share)} ${ruleText(rule)} is cut down to ${ruleText({ ...rule, length })}, rounded down to the nearest half day.`;

/** What Requirements are judged by in one Leave year. */
interface Judging {
  rules: readonly SchedulingRule[];
  pieces: readonly TimeOffSpan[];
  calendar: WorkingCalendar;
  bounds: LeaveYearBounds;
  cutFrom?: CutFrom | undefined;
  employed: RuleEmployment;
  today: string;
}

/**
 * The part of the Leave year `bounds` the Worker is employed, its first
 * and last days, and how a Requirement's length is cut down to it: to its
 * share of the year's days, or of the twelve months `cutFrom`, rounded down
 * to the half day, a week as many days as the Worker works one on the first
 * day, with why. A Block's is then in days; a total's in weeks is still in
 * weeks, that many days as their share of one on the first day, as each of
 * its days counts as its own share (`countsTowards`). None where they're
 * employed on no day of it.
 */
export function employedPartOf({
  calendar,
  bounds,
  cutFrom,
  employed,
}: Pick<Judging, "calendar" | "bounds" | "cutFrom" | "employed">) {
  const { day: from, reason } = employedFrom(
    employed.startDate,
    employed.waitingPeriod,
    { bounds, cutFrom },
  );
  const to =
    employed.leavingDate !== null && employed.leavingDate < bounds.end
      ? employed.leavingDate
      : bounds.end;
  if (from > to) return undefined;
  const wholeYear = cutFrom ?? bounds;
  const dayCount = dayNumber(to) - dayNumber(from) + 1;
  const of = dayNumber(wholeYear.end) - dayNumber(wholeYear.start) + 1;
  const share = dayCount / of;
  return {
    from,
    to,
    lengthOf: (
      rule: Requirement,
    ): Pick<AppliedRequirement, "length" | "cutDownFrom" | "madeUp"> => {
      if (share >= 1) return { length: rule.length };
      const aWeek = daysAWeekOn(calendar, from);
      const whole = inDays(rule.length, aWeek);
      const days = Math.floor(whole * 2 * share + epsilon) / 2;
      const length: RuleLength =
        isTotal(rule) && rule.length.unit === "weeks"
          ? { amount: days / aWeek, unit: "weeks" }
          : { amount: days, unit: "days" };
      return {
        length,
        cutDownFrom: rule.length,
        madeUp: cutDownText(rule, length, {
          from: reason && { day: from, reason },
          to: to < bounds.end ? to : undefined,
          days: dayCount,
          of,
        }),
      };
    },
  };
}

/**
 * Each Requirement of `rules` that applies in the Leave year `bounds`, of
 * a Block (`blockRequirementsOf`) or of a total (`totalRequirementOf`), in
 * the rules' order.
 */
export function requirementsOf(judging: Judging): AppliedRequirement[] {
  const blocks = blockRequirementsOf(judging);
  const total = totalRequirementOf(judging);
  return judging.rules.flatMap((rule): AppliedRequirement[] =>
    isTotal(rule)
      ? total
        ? [total]
        : []
      : blocks.filter((block) => block.rule === rule),
  );
}

/**
 * What a whole Working day `date` counts towards a total of `length`: in
 * weeks, its share of one by the Working pattern in force on it, a fifth
 * for a Worker working five days a week then; in days, a day.
 */
export const countsTowards = (
  { length }: Pick<AppliedTotal, "length">,
  calendar: WorkingCalendar,
  date: string,
) => (length.unit === "weeks" ? 1 / daysAWeekOn(calendar, date) : 1);

/**
 * The Requirement of a total in `rules` where it applies in the Leave year
 * `bounds`, and how it stands on `today`: every Working day of `pieces`,
 * one Type's Standing Time off, inside the Leave year counts, whatever it
 * uses, a Half day half, in weeks each as its share of one by the Working
 * pattern in force that day. Until the year ends it's booked once they come
 * to its length, not yet booked before; after, met or unmet.
 *
 * Its length is cut down where `employed` or `cutFrom` leaves only part of
 * the year (`employedPartOf`), one in weeks staying in weeks. It doesn't apply where that comes
 * to nothing, or to more than the Working days employed do.
 */
export function totalRequirementOf({
  rules,
  pieces,
  calendar,
  bounds,
  cutFrom,
  employed,
  today,
}: Judging): AppliedTotal | undefined {
  const rule = rules.find(isTotal);
  const part = rule && employedPartOf({ calendar, bounds, cutFrom, employed });
  if (!part) return undefined;
  const lengths = part.lengthOf(rule);
  const { amount } = lengths.length;
  const counted = (days: readonly string[]) =>
    days.reduce((sum, day) => sum + countsTowards(lengths, calendar, day), 0);
  const holds = counted(workingDaysBetween(calendar, part.from, part.to));
  if (amount <= 0 || amount > holds + epsilon) return undefined;
  // Their Blocks, as those never cover a day twice.
  const booked = blocksOf(
    piecesWithin(pieces, bounds.start, bounds.end),
    calendar,
  ).reduce(
    (sum, { firstDay, lastDay, startsAfternoon, endsMorning }) =>
      sum +
      counted(workingDaysBetween(calendar, firstDay, lastDay)) -
      (startsAfternoon ? countsTowards(lengths, calendar, firstDay) / 2 : 0) -
      (endsMorning ? countsTowards(lengths, calendar, lastDay) / 2 : 0),
    0,
  );
  const enough = booked + epsilon >= amount;
  const ended = today > bounds.end;
  const applied = {
    rule,
    state: standsAs(enough, ended),
    ...lengths,
    booked: withoutNoise(booked),
    toBook: enough ? 0 : withoutNoise(amount - booked),
  };
  return { ...applied, line: totalLineOf(applied) };
}

/** A sum of shares without the noise adding them up leaves: 2.5, not 2.4999…. */
const withoutNoise = (sum: number) => Math.round(sum * 1e9) / 1e9;

/** How one stands, by whether it's `enough`, and its time has `ended`. */
const standsAs = (enough: boolean, ended: boolean): RequirementState =>
  enough ? (ended ? "met" : "booked") : ended ? "unmet" : "notYetBooked";

/**
 * Each Requirement of a Block in `rules` that applies in the Leave year
 * `bounds`, and how it stands on `today`, by `pieces`, one Type's Standing Time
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
 * Leaving date. The days of a Waiting period in which nothing is earned
 * count as before the Start date (`employedFrom`). In a Leave year cut down
 * from the twelve months `cutFrom` (ADR 0106), its length is cut the same
 * way, to the share of those its days are, and one whose Season doesn't
 * open in its days asks nothing. Nothing else, Accrual,
 * Adjustments or Carry-over, changes it.
 */
export function blockRequirementsOf({
  rules,
  pieces,
  calendar,
  bounds,
  cutFrom,
  employed,
  today,
}: Judging): AppliedBlockRequirement[] {
  const requirements = rules.filter(isBlockRequirement);
  if (requirements.length === 0) return [];
  const employedPart = employedPartOf({ calendar, bounds, cutFrom, employed });
  if (!employedPart) return [];
  const { from, lengthOf } = employedPart;
  const whole = blocksOf(pieces, calendar);
  // The parts of the Blocks inside `span`, each with its whole Block.
  const partsIn = (span: DaySpan) =>
    blocksOf(piecesWithin(pieces, span.firstDay, span.lastDay), calendar).map(
      (part) => ({
        part,
        block: whole.find(
          ({ firstDay, lastDay }) =>
            firstDay <= part.firstDay && lastDay >= part.lastDay,
        )!,
      }),
    );
  const inYear = partsIn({ firstDay: bounds.start, lastDay: bounds.end });
  return requirements.flatMap((rule): AppliedBlockRequirement[] => {
    const season = rule.season && seasonIn(rule.season, bounds);
    if (rule.season && !season) return [];
    // Its Season's days, or the Leave year's where it has none.
    const span = season ?? { firstDay: bounds.start, lastDay: bounds.end };
    // The Working days of its Season employed, or the Leave year's.
    const working = workingDaysBetween(
      calendar,
      from > span.firstDay ? from : span.firstDay,
      employed.leavingDate !== null && employed.leavingDate < span.lastDay
        ? employed.leavingDate
        : span.lastDay,
    ).length;
    const parts = season ? partsIn(season) : inYear;
    const ended = today > span.lastDay;
    const lengths = lengthOf(rule);
    const { length } = lengths;
    const needed = inDays(length, daysAWeekOn(calendar, from));
    if (needed <= 0 || needed > working + epsilon) return [];
    const meeting = parts.find(
      ({ part, block }) =>
        part.days + epsilon >=
        inDays(length, daysAWeekOn(calendar, block.firstDay)),
    )?.block;
    const applied = {
      rule,
      state: standsAs(meeting !== undefined, ended),
      ...(meeting && {
        block: { firstDay: meeting.firstDay, lastDay: meeting.lastDay },
      }),
      ...(season && { season }),
      ...lengths,
    };
    return [{ ...applied, line: lineOf(applied) }];
  });
}

/**
 * The Requirements a Leave year's Balance card shows, by `pieces`, one
 * Type's Standing Time off, on `today`: the `leaveYear`'s own,
 * but for one whose Season, past the year's end, is still open, which
 * stays on the card of the year after instead, until it closes. One that
 * shows for both years gives its Season's dates each time ("3 weeks in one
 * go, 1 May–30 Sep 2026: …"); one that shows for the year before alone
 * names that year ("For the Leave year to 31 Aug 2026: …").
 */
export function cardRequirementsOf({
  leaveYears,
  leaveYear,
  today,
  ...judging
}: {
  rules: readonly SchedulingRule[];
  pieces: readonly TimeOffSpan[];
  calendar: WorkingCalendar;
  leaveYears: WorkerLeaveYears;
  leaveYear: WorkerLeaveYear;
  employed: RuleEmployment;
  today: string;
}): AppliedRequirement[] {
  // Whether its year has ended and its Season hasn't closed.
  const carried = (
    { season }: AppliedBlockRequirement,
    { end }: LeaveYearBounds,
  ) => season !== undefined && today > end && today <= season.lastDay;
  // A total has no Season, so it's only ever on its own year's card.
  const earlier = leaveYearsReaching(leaveYears, leaveYear.bounds).flatMap(
    ({ bounds, cutFrom }) =>
      blockRequirementsOf({ ...judging, bounds, cutFrom, today })
        .filter((requirement) => carried(requirement, bounds))
        .map((requirement) => ({ requirement, ending: bounds.end })),
  );
  const { bounds, cutFrom } = leaveYear;
  const own = requirementsOf({ ...judging, bounds, cutFrom, today }).filter(
    (requirement) =>
      !asksForBlock(requirement) || !carried(requirement, bounds),
  );
  const twice = ({ rule }: AppliedRequirement) =>
    [earlier.map(({ requirement }) => requirement), own].every((shown) =>
      shown.some((its) => its.rule.id === rule.id),
    );
  const dated = (
    requirement: AppliedBlockRequirement,
  ): AppliedBlockRequirement => {
    const shown = { ...requirement, showsTwice: true as const };
    return { ...shown, line: lineOf(shown) };
  };
  return [
    ...earlier.map(({ requirement, ending }) =>
      twice(requirement)
        ? dated(requirement)
        : {
            ...requirement,
            forLeaveYearEnding: ending,
            line: `For the Leave year to ${shortDayText(ending)}: ${requirement.line}`,
          },
    ),
    ...own.map((requirement) =>
      asksForBlock(requirement) && twice(requirement)
        ? dated(requirement)
        : requirement,
    ),
  ];
}

/**
 * The Leave years before the one with `bounds` whose Seasons may run on
 * into it, latest first: the one before, and past any cut down, which are
 * shorter than a Season may be, the one before that.
 */
export function leaveYearsReaching(
  leaveYears: WorkerLeaveYears,
  bounds: LeaveYearBounds,
): WorkerLeaveYear[] {
  const before = leaveYearBefore(leaveYears, bounds);
  return before.cutFrom
    ? [before, ...leaveYearsReaching(leaveYears, before.bounds)]
    : [before];
}

/**
 * The days whose Time off Requirements in the Leave years from `first` to
 * `last` are judged by, their Blocks running across a Leave year's ends:
 * from the first of `leaveYearsReaching` to the end of the Leave year after.
 */
export const spanJudgedOver = (
  leaveYears: WorkerLeaveYears,
  first: LeaveYearBounds,
  last: LeaveYearBounds = first,
): LeaveYearBounds => ({
  start: leaveYearsReaching(leaveYears, first).at(-1)!.bounds.start,
  end: leaveYearAfter(leaveYears, last).bounds.end,
});

/**
 * The Leave years the Requirements of Time off on `spans` are judged in:
 * those its first and last days fall in, and the ones before, whose
 * Seasons may run on into them.
 */
export const judgedLeaveYears = (
  leaveYears: WorkerLeaveYears,
  spans: readonly DaySpan[],
) =>
  leaveYearsHolding(
    leaveYears,
    spans.flatMap(({ firstDay, lastDay }) =>
      [firstDay, lastDay].flatMap((day) => {
        const { bounds } = leaveYearHolding(leaveYears, day);
        return [
          ...leaveYearsReaching(leaveYears, bounds).map(
            (before) => before.bounds.start,
          ),
          day,
        ];
      }),
    ),
  );

/**
 * What new Time off or a change to one Type's Standing Time off `pieces`
 * does to its Requirements, in those of the Worker's `leaveYears` it
 * touches: removing the piece `removing`, if any, and
 * adding `adding`, if any, judged with the Blocks and the total they make.
 * A Requirement that wasn't met before and would be after, in a neutral
 * line ("Meets 1 week in one go."), and one booked before and not after, in
 * a warning ("1 week in one go goes back to not yet booked."). Where it
 * touches several Leave years, a total's names its own ("Meets 4 weeks in
 * the Leave year to 31 Dec 2026."). Never a refusal.
 */
export function requirementChangesOf({
  rules,
  pieces,
  calendar,
  leaveYears,
  employed,
  today,
  removing,
  adding,
}: {
  rules: readonly SchedulingRule[];
  pieces: readonly SchedulingPiece[];
  calendar: WorkingCalendar;
  leaveYears: WorkerLeaveYears;
  employed: RuleEmployment;
  today: string;
  removing?: string;
  adding?: TimeOffSpan;
}): { meets: string[]; unbooks: string[] } {
  const meets = new Set<string>();
  const unbooks = new Set<string>();
  if (!rules.some(isRequirement)) return { meets: [], unbooks: [] };
  const removed = pieces.find(({ id }) => id === removing);
  // Requirements are judged on dates alone, so what's added needs no id.
  const after: TimeOffSpan[] = [
    ...pieces.filter(({ id }) => id !== removing),
    ...(adding ? [adding] : []),
  ];
  const touched = [removed, adding].filter((span) => span !== undefined);
  const met = (state: RequirementState) =>
    state === "booked" || state === "met";
  const compare = (
    before: AppliedRequirement,
    then: AppliedRequirement,
    named = "",
  ) => {
    const shown = `${ruleText({ ...then.rule, length: then.length })}${named}`;
    if (!met(before.state) && met(then.state)) meets.add(`Meets ${shown}.`);
    if (before.state === "booked" && then.state === "notYetBooked") {
      unbooks.add(`${shown} goes back to not yet booked.`);
    }
  };
  const judging = { rules, calendar, employed, today };
  for (const { bounds, cutFrom } of judgedLeaveYears(leaveYears, touched)) {
    const inYear = { ...judging, bounds, cutFrom };
    const now = blockRequirementsOf({ ...inYear, pieces: after });
    for (const before of blockRequirementsOf({ ...inYear, pieces })) {
      const then = now.find(({ rule }) => rule.id === before.rule.id);
      if (then) compare(before, then);
    }
  }
  const years = leaveYearsTouched(leaveYears, touched);
  for (const { bounds, cutFrom } of years) {
    const inYear = { ...judging, bounds, cutFrom };
    const before = totalRequirementOf({ ...inYear, pieces });
    const then = totalRequirementOf({ ...inYear, pieces: after });
    if (before && then) {
      // A total's text ends "in the Leave year".
      const named = years.length > 1 ? ` to ${shortDayText(bounds.end)}` : "";
      compare(before, then, named);
    }
  }
  return { meets: [...meets], unbooks: [...unbooks] };
}

/**
 * Every Leave year with a day of `spans`, those one covers whole included,
 * which a total is judged in.
 */
const leaveYearsTouched = (
  leaveYears: WorkerLeaveYears,
  spans: readonly DaySpan[],
) =>
  leaveYearsHolding(
    leaveYears,
    spans.flatMap(({ firstDay, lastDay }) =>
      leaveYearsBetween(leaveYears, firstDay, lastDay).map(
        ({ bounds }) => bounds.start,
      ),
    ),
  );
