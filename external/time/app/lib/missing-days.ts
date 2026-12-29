/**
 * Which of a Worker's days need a Timesheet record, and which are Missing
 * (ADRs 0076, 0077): the one rule My timesheet, Team, the reminders and the
 * export all go by, so they agree. Nothing of it is stored: it's worked out
 * from the calendars and the Time off as they stand. Pure and client-safe;
 * now is always an argument.
 */
import type { TimesheetDayRecord } from "@poc/events";

import { addDays } from "./days.ts";
import type { Timesheet } from "./policies.ts";
import {
  halvesOn,
  standingStates,
  type TimeOffState,
  type TimeOffSpan,
} from "./time-off.ts";
import { type WorkingCalendar, workingDaysBetween } from "./working-days.ts";

export interface MissingDaysInput {
  timesheet: Timesheet;
  startDate: string;
  leavingDate: string | null;
  calendar: WorkingCalendar;
  timeOff: readonly (Omit<TimeOffSpan, "lastDay"> & {
    lastDay: string | null;
    state: TimeOffState;
  })[];
  recorded: readonly Pick<
    TimesheetDayRecord,
    "date" | "stretches" | "notWorked"
  >[];
  now: Date;
  since?: string | undefined;
}

/** The latest day that is over everywhere at `now`: it ends in UTC−12, at 12:00 UTC the day after. */
export const lastDayGone = (now: Date) =>
  addDays(
    new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString().slice(0, 10),
    -1,
  );

export const missingWindow = 28;

export function daysThatMayBeMissing({
  timesheet,
  startDate,
  leavingDate,
  now,
  since,
}: Pick<
  MissingDaysInput,
  "timesheet" | "startDate" | "leavingDate" | "now" | "since"
>): { from: string; to: string } | undefined {
  if (timesheet.state !== "required") return undefined;
  const from = [timesheet.from, startDate, since ?? ""].reduce((a, b) =>
    a > b ? a : b,
  );
  const gone = lastDayGone(now);
  const to = leavingDate !== null && leavingDate < gone ? leavingDate : gone;
  return from <= to ? { from, to } : undefined;
}

export function missingDays(input: MissingDaysInput): string[] {
  const { calendar, timeOff, recorded } = input;
  const days = daysThatMayBeMissing(input);
  if (!days) return [];
  const { from, to } = days;
  const standing = timeOff
    .filter(({ state }) =>
      (standingStates as readonly string[]).includes(state),
    )
    .map((piece) => ({ ...piece, lastDay: piece.lastDay ?? to }));
  const kept = new Set(
    recorded
      .filter(({ stretches, notWorked }) => notWorked || stretches.length > 0)
      .map(({ date }) => date),
  );
  const missing: string[] = [];
  for (const date of workingDaysBetween(calendar, from, to)) {
    if (kept.has(date)) continue;
    const halves = standing.map((piece) => halvesOn(piece, date));
    const covered =
      halves.some(({ morning }) => morning) &&
      halves.some(({ afternoon }) => afternoon);
    if (!covered) missing.push(date);
  }
  return missing;
}
