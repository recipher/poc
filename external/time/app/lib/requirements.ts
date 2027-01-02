/**
 * Requirements (ADR 0099, ADR 0100): how a Worker's Standing Time off
 * stands against the Requirements of a Type's Scheduling rules in a Leave
 * year, of a Block here and of a total by `totals.ts`, on the card and for new Time off or a change, worked out when
 * read. None ever refuses Time off. Pure and client-safe: today is always
 * an argument.
 */
import { formatDate, formatDateRange } from "@poc/ui/lib/date";

import { blocksOf } from "./blocks.ts";
import { chargedDaysBetween, type DayCount } from "./day-counts.ts";
import { type DaySpan } from "./days.ts";
import {
  type AppliedLength,
  employedPartOf,
  type Judging,
  piecesWithin,
  type RequirementState,
  requirementStateText,
  standsAs,
} from "./judging.ts";
import {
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
  type RuleEmployment,
  ruleText,
  type SchedulingPiece,
  type SchedulingRule,
} from "./scheduling.ts";
import { seasonDatesText, seasonIn } from "./seasons.ts";
import type { TimeOffSpan } from "./time-off.ts";
import { type AppliedTotal, totalRequirementOf } from "./totals.ts";
import type { WorkingCalendar } from "./working-days.ts";

/**
 * A Requirement of a Block that applies in a Leave year: how it stands, the
 * Block that books or meets it, its length there, and its line, as the card
 * says it.
 */
export interface AppliedBlockRequirement extends AppliedLength {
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
 * A Requirement as its line names it, `inCalendarDays` where its Type is, at its length in its Leave year: as
 * its rule reads, or where the card shows it for two Leave years, with its
 * Season's dates: "2 weeks in one go, 1 May–31 Oct 2027".
 */
export const requirementText = (
  {
    rule,
    length,
    season,
    showsTwice,
  }: Pick<AppliedBlockRequirement, "rule" | "length" | "season" | "showsTwice">,
  inCalendarDays = false,
) =>
  showsTwice && season
    ? `${ruleText({ kind: rule.kind, id: rule.id, length }, [], inCalendarDays)}, ${seasonDatesText(season)}`
    : ruleText({ ...rule, length }, [], inCalendarDays);

/** The line of a Requirement of a Block, as the card says it. */
const lineOf = (
  requirement: Omit<AppliedBlockRequirement, "line">,
  dayCount: DayCount | undefined,
) =>
  `${requirementText(requirement, dayCount !== undefined)}: ${requirementStateText[requirement.state]}${requirement.block ? `, ${formatDateRange(requirement.block.firstDay, requirement.block.lastDay)}` : ""}`;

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
 * Adjustments or Carry-over, changes it. For a Type in calendar days, the
 * days its `dayCount` counts take the place of Working days throughout, and
 * a week is as many as it counts in one.
 */
export function blockRequirementsOf({
  rules,
  pieces,
  calendar,
  bounds,
  cutFrom,
  employed,
  today,
  dayCount,
}: Judging): AppliedBlockRequirement[] {
  const requirements = rules.filter(isBlockRequirement);
  if (requirements.length === 0) return [];
  const employedPart = employedPartOf({
    calendar,
    bounds,
    cutFrom,
    employed,
    dayCount,
  });
  if (!employedPart) return [];
  const { from, lengthOf } = employedPart;
  const whole = blocksOf(pieces, calendar, dayCount);
  // The parts of the Blocks inside `span`, each with its whole Block.
  const partsIn = (span: DaySpan) =>
    blocksOf(
      piecesWithin(pieces, span.firstDay, span.lastDay),
      calendar,
      dayCount,
    ).map((part) => ({
      part,
      block: whole.find(
        ({ firstDay, lastDay }) =>
          firstDay <= part.firstDay && lastDay >= part.lastDay,
      )!,
    }));
  const inYear = partsIn({ firstDay: bounds.start, lastDay: bounds.end });
  return requirements.flatMap((rule): AppliedBlockRequirement[] => {
    const season = rule.season && seasonIn(rule.season, bounds);
    if (rule.season && !season) return [];
    // Its Season's days, or the Leave year's where it has none.
    const span = season ?? { firstDay: bounds.start, lastDay: bounds.end };
    // The days a Block may count of its Season employed, or the Leave year's.
    const available = chargedDaysBetween(
      calendar,
      from > span.firstDay ? from : span.firstDay,
      employed.leavingDate !== null && employed.leavingDate < span.lastDay
        ? employed.leavingDate
        : span.lastDay,
      dayCount,
    ).length;
    const parts = season ? partsIn(season) : inYear;
    const ended = today > span.lastDay;
    const lengths = lengthOf(rule);
    const { length } = lengths;
    const needed = inDays(length, daysAWeekOn(calendar, from, dayCount));
    if (needed <= 0 || needed > available + epsilon) return [];
    const meeting = parts.find(
      ({ part, block }) =>
        part.days + epsilon >=
        inDays(length, daysAWeekOn(calendar, block.firstDay, dayCount)),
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
    return [{ ...applied, line: lineOf(applied, dayCount) }];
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
  dayCount: DayCount | undefined;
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
    return { ...shown, line: lineOf(shown, judging.dayCount) };
  };
  return [
    ...earlier.map(({ requirement, ending }) =>
      twice(requirement)
        ? dated(requirement)
        : {
            ...requirement,
            forLeaveYearEnding: ending,
            line: `For the Leave year to ${formatDate(ending)}: ${requirement.line}`,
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
  dayCount,
  today,
  removing,
  adding,
}: {
  rules: readonly SchedulingRule[];
  pieces: readonly SchedulingPiece[];
  calendar: WorkingCalendar;
  leaveYears: WorkerLeaveYears;
  employed: RuleEmployment;
  dayCount: DayCount | undefined;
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
    const shown = `${ruleText({ ...then.rule, length: then.length }, [], dayCount !== undefined)}${named}`;
    if (!met(before.state) && met(then.state)) meets.add(`Meets ${shown}.`);
    if (before.state === "booked" && then.state === "notYetBooked") {
      unbooks.add(`${shown} goes back to not yet booked.`);
    }
  };
  const judging = { rules, calendar, employed, dayCount, today };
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
      const named = years.length > 1 ? ` to ${formatDate(bounds.end)}` : "";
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
