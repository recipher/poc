/**
 * The days off leave in calendar days stops just short of (ADR 0119):
 * someone who books Monday to Friday pays for 5 days and is off for 9. The
 * Worker is told as they ask and the Approver as they decide, and nothing
 * is refused, added or stored. Pure and client-safe.
 */
import { addDays, weekdayShortText } from "./days.ts";
import type { Unit } from "./policies.ts";
import type { EmployedDays } from "./time-off.ts";
import { dayOf, type WorkingCalendar } from "./working-days.ts";

/**
 * The days in a row the Worker doesn't work from `date` on, or, with a
 * `step` of -1, back from it, in date order: weekends, days off under their
 * Working pattern, Holidays and Closures, none outside their employment.
 */
function daysOffFrom(
  calendar: WorkingCalendar,
  { startDate, leavingDate }: EmployedDays,
  date: string,
  step: 1 | -1,
): string[] {
  const days: string[] = [];
  for (
    let day = date;
    day >= startDate &&
    (leavingDate === null || day <= leavingDate) &&
    dayOf(calendar, day).kind !== "working";
    day = addDays(day, step)
  ) {
    days.push(day);
  }
  return step === 1 ? days : days.reverse();
}

/** Days in a row: "Sat 21 Aug and Sun 22 Aug", "Fri 20 Aug to Sun 22 Aug". */
const runText = (days: readonly string[]) =>
  days.length > 2
    ? `${weekdayShortText(days[0]!)} to ${weekdayShortText(days.at(-1)!)}`
    : days.map(weekdayShortText).join(" and ");

/**
 * What Time off counted in `unit` over `span` says of the days just before
 * and just after it that the Worker doesn't work and it doesn't take in, to
 * them or to their Approver: "Stops short of days you don't work: Sat 21
 * Aug and Sun 22 Aug just after it." Nothing where there are none, or in
 * any Unit but calendar days, and nothing of what follows Open Absence.
 * Days inside it that its Day count leaves out are `passedOverText`'s.
 */
export function daysOffBesideText({
  unit,
  calendar,
  span: { firstDay, lastDay },
  employed,
  forApprover,
}: {
  unit: Unit;
  calendar: WorkingCalendar;
  span: { firstDay: string; lastDay: string | null };
  employed: EmployedDays;
  forApprover: boolean;
}): string | undefined {
  if (unit !== "calendarDays") return undefined;
  const before = daysOffFrom(calendar, employed, addDays(firstDay, -1), -1);
  const after =
    lastDay === null
      ? []
      : daysOffFrom(calendar, employed, addDays(lastDay, 1), 1);
  const sides = [
    ...(before.length > 0 ? [`${runText(before)} just before it`] : []),
    ...(after.length > 0 ? [`${runText(after)} just after it`] : []),
  ];
  return sides.length === 0
    ? undefined
    : `Stops short of days ${forApprover ? "they" : "you"} don’t work: ${sides.join(", ")}.`;
}
