/**
 * The reminder of a Requirement still to book (ADR 0074, ADR 0079): the
 * last day a Block could start inside its Season, or its Leave year,
 * and still meet it, the last day what's missing of a total would still
 * fit in its Leave year, and which Requirements are due their reminder on
 * a day. Pure and client-safe: today is always an argument.
 */
import { blocksOf } from "./blocks.ts";
import { reminderLead } from "./carry-overs.ts";
import { addDays } from "./days.ts";
import {
  type CutFrom,
  leaveYearAfter,
  leaveYearHolding,
  type LeaveYearBounds,
  type WorkerLeaveYears,
} from "./leave-year.ts";
import {
  daysAWeekOn,
  epsilon,
  inDays,
  lastDayBy,
  type RuleEmployment,
  type SchedulingRule,
  type StandingPieceOfType,
} from "./scheduling.ts";
import {
  type AppliedBlockRequirement,
  type AppliedRequirement,
  type AppliedTotal,
  asksForBlock,
  countsTowards,
  employedPartOf,
  leaveYearsReaching,
  requirementsOf,
} from "./requirements.ts";
import type { TimeOffSpan } from "./time-off.ts";
import { type WorkingCalendar, workingDaysBetween } from "./working-days.ts";

/**
 * The last day a Block of `requirement`'s length could start and still
 * meet it, running to the end of its Season, or with none of the Leave
 * year `bounds`: the latest Working day with enough Working days from it
 * to that end, a week as many as the Worker works one on that day. None
 * where no day has.
 */
export function lastStartOf({
  requirement,
  calendar,
  bounds,
}: {
  requirement: Pick<AppliedBlockRequirement, "length" | "season">;
  calendar: WorkingCalendar;
  bounds: LeaveYearBounds;
}): string | undefined {
  const { firstDay, lastDay } = requirement.season ?? {
    firstDay: bounds.start,
    lastDay: bounds.end,
  };
  return workingDaysBetween(calendar, firstDay, lastDay)
    .reverse()
    .find(
      (day, later) =>
        later + 1 + epsilon >=
        inDays(requirement.length, daysAWeekOn(calendar, day)),
    );
}

/** The days a piece of Standing Time off takes up, open with no last day. */
export type TakenDays = Pick<
  StandingPieceOfType,
  "firstDay" | "lastDay" | "startsAfternoon" | "endsMorning"
>;

/**
 * The last day on which what's `toBook` of `total` would still fit in the
 * part of its Leave year `bounds` the Worker is employed, around `taken`,
 * all their Standing Time off, of any Type: the latest Working day with
 * enough left free from it to that part's end, each day counting its share
 * as it would booked (`countsTowards`), one with a Half day taken half. An
 * open piece takes up its days to `today` alone. None where no day has, so
 * that it no longer fits; one before `today` has passed, so neither does it.
 * Asked only of a total not yet booked.
 */
export function lastFitOf({
  total,
  taken,
  calendar,
  bounds,
  cutFrom,
  employed,
  today,
}: {
  total: Pick<AppliedTotal, "length" | "toBook">;
  taken: readonly TakenDays[];
  calendar: WorkingCalendar;
  bounds: LeaveYearBounds;
  cutFrom?: CutFrom | undefined;
  employed: RuleEmployment;
  today: string;
}): string | undefined {
  const part = employedPartOf({ calendar, bounds, cutFrom, employed });
  if (!part) return undefined;
  // As Blocks, no two of which share a Working day.
  const blocks = blocksOf(
    taken.map((piece) => ({ ...piece, lastDay: lastDayBy(piece, today) })),
    calendar,
  );
  const freeOn = (day: string) => {
    const block = blocks.find(
      ({ firstDay, lastDay }) => firstDay <= day && day <= lastDay,
    );
    if (!block) return 1;
    return (
      (block.startsAfternoon && day === block.firstDay ? 0.5 : 0) +
      (block.endsMorning && day === block.lastDay ? 0.5 : 0)
    );
  };
  let fits = 0;
  return workingDaysBetween(calendar, part.from, part.to)
    .reverse()
    .find((day) => {
      fits += freeOn(day) * countsTowards(total, calendar, day);
      return fits + epsilon >= total.toBook;
    });
}

/** A Requirement due its reminder, in the Leave year it's for. */
export interface DueRequirement {
  requirement: AppliedRequirement;
  bounds: LeaveYearBounds;
  /**
   * The last day its Block could start (`lastStartOf`), or what's missing
   * of a total would fit (`lastFitOf`).
   */
  lastStart: string;
}

/**
 * The Requirements in `rules` due their reminder on `today`, by `pieces`,
 * one Type's Standing Time off, and for a total `taken`, all of theirs, of
 * any Type, which a Block's never looks at: each that applies in the
 * Leave year before, this one or the next (whose Season may open soon), is
 * not yet booked, whose last start is at most `reminderLead` days off and not
 * passed, while the Worker is employed on it. Whether one was reminded
 * already is the caller's to know.
 */
export function requirementRemindersDue({
  rules,
  pieces,
  taken,
  calendar,
  leaveYears,
  employed,
  today,
}: {
  rules: readonly SchedulingRule[];
  pieces: readonly TimeOffSpan[];
  taken: readonly TakenDays[];
  calendar: WorkingCalendar;
  leaveYears: WorkerLeaveYears;
  employed: RuleEmployment;
  today: string;
}): DueRequirement[] {
  const current = leaveYearHolding(leaveYears, today);
  return [
    ...leaveYearsReaching(leaveYears, current.bounds),
    current,
    leaveYearAfter(leaveYears, current.bounds),
  ].flatMap(({ bounds, cutFrom }) =>
    requirementsOf({
      rules,
      pieces,
      calendar,
      bounds,
      cutFrom,
      employed,
      today,
    }).flatMap((requirement): DueRequirement[] => {
      if (requirement.state !== "notYetBooked") return [];
      const lastStart = asksForBlock(requirement)
        ? lastStartOf({ requirement, calendar, bounds })
        : lastFitOf({
            total: requirement,
            taken,
            calendar,
            bounds,
            cutFrom,
            employed,
            today,
          });
      const due =
        lastStart !== undefined &&
        today <= lastStart &&
        addDays(today, reminderLead) >= lastStart &&
        employed.startDate <= lastStart &&
        (employed.leavingDate === null || employed.leavingDate >= lastStart);
      return due ? [{ requirement, bounds, lastStart }] : [];
    }),
  );
}
