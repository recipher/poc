/**
 * Requirements (ADR 0099, ADR 0100): how a Worker's Standing Time off
 * stands against the Requirements of a Type's Scheduling rules in a Leave
 * year, on the card and for new Time off or a change, worked out when
 * read. None ever refuses Time off. Pure and client-safe: today is always
 * an argument.
 */
import { employedFrom } from "./accrual.ts";
import { lastEndedText } from "./entitlement-text.ts";
import { blocksOf } from "./blocks.ts";
import { datesText, dayNumber, type DaySpan, shortDayText } from "./days.ts";
import {
  leaveYearAfter,
  leaveYearBefore,
  leaveYearHolding,
  leaveYearsHolding,
  type LeaveYearBounds,
  type WorkerLeaveYear,
  type WorkerLeaveYears,
} from "./leave-year.ts";
import {
  daysAWeekOn,
  epsilon,
  inDays,
  isRequirement,
  type Requirement,
  type RuleEmployment,
  type RuleLength,
  ruleText,
  type SchedulingPiece,
  type SchedulingRule,
} from "./scheduling.ts";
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
 * A Requirement that applies in a Leave year: how it stands, the Block
 * that books or meets it, its length there, cut down from the rule's
 * (`cutDownFrom`) where the Worker is employed for only part of the
 * year, with the sentence that says why (`madeUp`), and its line, as the
 * card says it.
 */
export interface AppliedRequirement {
  rule: Requirement;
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
}: Pick<AppliedRequirement, "rule" | "length" | "season" | "showsTwice">) =>
  showsTwice && season
    ? `${ruleText({ kind: rule.kind, id: rule.id, length })}, ${seasonDatesText(season)}`
    : ruleText({ ...rule, length });

/** A Requirement's line, as the card says it. */
const lineOf = (requirement: Omit<AppliedRequirement, "line">) =>
  `${requirementText(requirement)}: ${requirementStateText[requirement.state]}${requirement.block ? `, ${datesText(requirement.block.firstDay, requirement.block.lastDay)}` : ""}`;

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
function cutDownText(
  rule: Requirement,
  length: RuleLength,
  { bounds, cutFrom }: Pick<WorkerLeaveYear, "bounds" | "cutFrom">,
  from: string,
  to: string,
  waited: boolean,
) {
  const why =
    from > bounds.start
      ? waited
        ? "the day after the Waiting period"
        : "the Start date"
      : cutFrom && lastEndedText;
  const start = why && `${why}, ${shortDayText(from)}`;
  const leaving = to < bounds.end && `the Leaving date, ${shortDayText(to)}`;
  const cause = [start, leaving].filter(Boolean).join(", and ");
  const leaves = start && leaving ? "leave" : "leaves";
  const employed = dayNumber(to) - dayNumber(from) + 1;
  const whole = cutFrom ?? bounds;
  const of = dayNumber(whole.end) - dayNumber(whole.start) + 1;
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
 * Leaving date. The days of a Waiting period in which nothing is earned
 * count as before the Start date (`employedFrom`). In a Leave year cut down
 * from the twelve months `cutFrom` (ADR 0106), its length is cut the same
 * way, to the share of those its days are, and one whose Season doesn't
 * open in its days asks nothing. Nothing else, Accrual,
 * Adjustments or Carry-over, changes it.
 */
export function requirementsOf({
  rules,
  pieces,
  calendar,
  bounds,
  cutFrom,
  employed,
  today,
}: {
  rules: readonly SchedulingRule[];
  pieces: readonly TimeOffSpan[];
  calendar: WorkingCalendar;
  bounds: LeaveYearBounds;
  cutFrom?: LeaveYearBounds | undefined;
  employed: RuleEmployment;
  today: string;
}): AppliedRequirement[] {
  const requirements = rules.filter(isRequirement);
  if (requirements.length === 0) return [];
  const { day: firstEmployed, waited } = employedFrom(
    employed.startDate,
    employed.waitingPeriod,
  );
  const from = firstEmployed > bounds.start ? firstEmployed : bounds.start;
  const to =
    employed.leavingDate !== null && employed.leavingDate < bounds.end
      ? employed.leavingDate
      : bounds.end;
  if (from > to) return [];
  const wholeYear = cutFrom ?? bounds;
  const share =
    (dayNumber(to) - dayNumber(from) + 1) /
    (dayNumber(wholeYear.end) - dayNumber(wholeYear.start) + 1);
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
  return requirements.flatMap((rule): AppliedRequirement[] => {
    const season = rule.season && seasonIn(rule.season, bounds);
    if (rule.season && !season) return [];
    // Its Season's days, or the Leave year's where it has none.
    const span = season ?? { firstDay: bounds.start, lastDay: bounds.end };
    // The Working days of its Season employed, or the Leave year's.
    const working = workingDaysBetween(
      calendar,
      firstEmployed > span.firstDay ? firstEmployed : span.firstDay,
      employed.leavingDate !== null && employed.leavingDate < span.lastDay
        ? employed.leavingDate
        : span.lastDay,
    ).length;
    const parts = season ? partsIn(season) : inYear;
    const ended = today > span.lastDay;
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
    const applied = {
      rule,
      state,
      ...(meeting && {
        block: { firstDay: meeting.firstDay, lastDay: meeting.lastDay },
      }),
      ...(season && { season }),
      length,
      ...(cut && {
        cutDownFrom: rule.length,
        madeUp: cutDownText(
          rule,
          length,
          { bounds, ...(cutFrom && { cutFrom }) },
          from,
          to,
          waited,
        ),
      }),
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
  const carried = ({ season }: AppliedRequirement, { end }: LeaveYearBounds) =>
    season !== undefined && today > end && today <= season.lastDay;
  const earlier = leaveYearsReaching(leaveYears, leaveYear.bounds).flatMap(
    ({ bounds, cutFrom }) =>
      requirementsOf({ ...judging, bounds, cutFrom, today })
        .filter((requirement) => carried(requirement, bounds))
        .map((requirement) => ({ requirement, ending: bounds.end })),
  );
  const { bounds, cutFrom } = leaveYear;
  const own = requirementsOf({ ...judging, bounds, cutFrom, today }).filter(
    (requirement) => !carried(requirement, bounds),
  );
  const twice = ({ rule }: AppliedRequirement) =>
    [earlier.map(({ requirement }) => requirement), own].every((shown) =>
      shown.some((its) => its.rule.id === rule.id),
    );
  const dated = (requirement: AppliedRequirement): AppliedRequirement => {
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
      twice(requirement) ? dated(requirement) : requirement,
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
 * adding `adding`, if any, judged with the Blocks they make. A Requirement
 * that wasn't met before and would be after, in a neutral line ("Meets 1
 * week in one go."), and one booked before and not after, in a warning
 * ("1 week in one go goes back to not yet booked."). Never a refusal.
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
  for (const { bounds, cutFrom } of judgedLeaveYears(leaveYears, touched)) {
    const judged = (judging: readonly TimeOffSpan[]) =>
      requirementsOf({
        rules,
        pieces: judging,
        calendar,
        bounds,
        cutFrom,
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
