/**
 * The reminder of a Requirement still to book (ADR 0074, ADR 0079): the
 * last day a Block could start inside its Season, or its Leave year,
 * and still meet it, and which Requirements are due their reminder on a
 * day. Pure and client-safe: today is always an argument.
 */
import { reminderLead } from "./carry-overs.ts";
import { addDays } from "./days.ts";
import {
  leaveYearBounds,
  leaveYearOn,
  type LeaveYearBounds,
} from "./leave-year.ts";
import type { LeaveYear } from "./policies.ts";
import {
  type AppliedRequirement,
  daysAWeekOn,
  epsilon,
  inDays,
  requirementsOf,
  type RuleEmployment,
  type SchedulingRule,
} from "./scheduling.ts";
import type { TimeOffSpan } from "./time-off.ts";
import { dayOf, type WorkingCalendar } from "./working-days.ts";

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
  requirement: Pick<AppliedRequirement, "length" | "season">;
  calendar: WorkingCalendar;
  bounds: LeaveYearBounds;
}): string | undefined {
  const { firstDay, lastDay } = requirement.season ?? {
    firstDay: bounds.start,
    lastDay: bounds.end,
  };
  let working = 0;
  for (let day = lastDay; day >= firstDay; day = addDays(day, -1)) {
    if (dayOf(calendar, day).kind !== "working") continue;
    working += 1;
    const needed = inDays(requirement.length, daysAWeekOn(calendar, day));
    if (working + epsilon >= needed) return day;
  }
  return undefined;
}

/** A Requirement due its reminder, in the Leave year it's for. */
export interface DueRequirement {
  requirement: AppliedRequirement;
  bounds: LeaveYearBounds;
  /** The last day its Block could start: see `lastStartOf`. */
  lastStart: string;
}

/**
 * The Requirements of `rules` due their reminder on `today`, by `pieces`,
 * one Type's Standing Time off: each that applies in the Leave year
 * before, this one or the next (whose Season may open soon), is not yet
 * booked, whose last start is at most `reminderLead` days off and not
 * passed, while the Worker is employed on it. Whether one was reminded
 * already is the caller's to know.
 */
export function requirementRemindersDue({
  rules,
  pieces,
  calendar,
  leaveYear,
  employed,
  today,
}: {
  rules: readonly SchedulingRule[];
  pieces: readonly TimeOffSpan[];
  calendar: WorkingCalendar;
  leaveYear: LeaveYear;
  employed: RuleEmployment;
  today: string;
}): DueRequirement[] {
  const year = leaveYearOn(leaveYear, today);
  return [year - 1, year, year + 1].flatMap((each) => {
    const bounds = leaveYearBounds(leaveYear, each);
    return requirementsOf({
      rules,
      pieces,
      calendar,
      bounds,
      employed,
      today,
    }).flatMap((requirement): DueRequirement[] => {
      if (requirement.state !== "notYetBooked") return [];
      const lastStart = lastStartOf({ requirement, calendar, bounds });
      const due =
        lastStart !== undefined &&
        today <= lastStart &&
        addDays(today, reminderLead) >= lastStart &&
        employed.startDate <= lastStart &&
        (employed.leavingDate === null || employed.leavingDate >= lastStart);
      return due ? [{ requirement, bounds, lastStart }] : [];
    });
  });
}
