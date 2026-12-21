/**
 * Requirements (ADR 0099, ADR 0100): how a Worker's Standing Time off
 * stands against the Requirements of a Type's Scheduling rules in a Leave
 * year, on the card and for new Time off or a change, worked out when
 * read. None ever refuses Time off. Pure and client-safe: today is always
 * an argument.
 */
import { blocksOf } from "./blocks.ts";
import {
  addDays,
  addMonths,
  datesText,
  dayNumber,
  type DaySpan,
  shortDayText,
} from "./days.ts";
import {
  leaveYearBounds,
  leaveYearOn,
  type LeaveYearBounds,
} from "./leave-year.ts";
import type { LeaveYear } from "./policies.ts";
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
import { seasonIn } from "./seasons.ts";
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
    // Its Season's days, or the Leave year's where it has none.
    const span = season ?? { firstDay: bounds.start, lastDay: bounds.end };
    // The Working days of its Season employed, or the Leave year's.
    const employedFrom =
      employed.startDate > span.firstDay ? employed.startDate : span.firstDay;
    const employedTo =
      employed.leavingDate !== null && employed.leavingDate < span.lastDay
        ? employed.leavingDate
        : span.lastDay;
    const working = workingDaysBetween(
      calendar,
      employedFrom,
      employedTo,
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
        line: `For the Leave year to ${shortDayText(before.end)}: ${requirement.line}`,
      })),
    ...requirementsOf({ ...judging, bounds, today }).filter(
      (requirement) => !carried(requirement, bounds),
    ),
  ];
}

/** The id a change's new dates go by among the pieces they're judged with. */
const changedId = "changed";

/**
 * What new Time off or a change to one Type's Standing Time off `pieces`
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
