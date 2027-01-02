/**
 * A Worker's Working patterns: each a cycle of one to four weeks, Monday
 * to Sunday, each day's length in minutes, net of breaks, zero for a day
 * not worked, in force from its date until the next one's. Week 1 is the
 * week containing its date. Which is in force on a date, how long a day
 * is under it, what's wrong with one about to be saved, and how one is
 * worded. Pure and client-safe; today is always an argument.
 */
import { formatDate } from "@poc/ui/lib/date";
import { isoWeekdays, isoWeekdayShortNames } from "@poc/ui/lib/working-weeks";

import { addDays, dayNumber, isIsoDate, isoWeekdayOf } from "./days.ts";
import { exactly, said } from "./said.ts";
import { durationText } from "./timesheet.ts";

/** One of a Worker's Working patterns. */
export interface WorkingPattern {
  id: string;
  /** The date it comes into force, in week 1 of its cycle. */
  from: string;
  /** How many weeks its cycle runs, 1 to 4. */
  weeks: number;
  /** Each day's length in minutes, `weeks` × 7 of them, Monday first. */
  minutes: number[];
}

/** The most weeks a cycle runs. */
export const maxWeeks = 4;

/** The longest a day may be, in minutes. */
export const dayMinutes = 24 * 60;

/** The weekdays' short names, Monday first. */
export const weekdayNames = isoWeekdays.map((day) => isoWeekdayShortNames[day]);

/** `patterns` by date, earliest first. */
export const byDate = <T extends { from: string }>(patterns: readonly T[]) =>
  [...patterns].sort((a, b) =>
    a.from < b.from ? -1 : a.from > b.from ? 1 : 0,
  );

/** The pattern in force on `date`, if any: the latest from on or before it. */
export function patternOn<T extends { from: string }>(
  patterns: readonly T[],
  date: string,
): T | undefined {
  let found: T | undefined;
  for (const pattern of patterns) {
    if (pattern.from <= date && (!found || pattern.from > found.from)) {
      found = pattern;
    }
  }
  return found;
}

/** The pattern after `pattern` in `patterns`, if any: the next to come into force. */
export const nextAfter = <T extends { from: string }>(
  patterns: readonly T[],
  pattern: { from: string },
) => byDate(patterns).find(({ from }) => from > pattern.from);

/** The Monday of `date`'s week. */
const mondayOf = (date: string) => addDays(date, 1 - isoWeekdayOf(date));

/**
 * The week of `pattern`'s cycle `date` falls in, from 0: week 1 is the
 * week containing its date.
 */
export function weekOfCycle(
  pattern: Pick<WorkingPattern, "from" | "weeks">,
  date: string,
): number {
  const weeksSince = Math.floor(
    (dayNumber(mondayOf(date)) - dayNumber(mondayOf(pattern.from))) / 7,
  );
  return ((weeksSince % pattern.weeks) + pattern.weeks) % pattern.weeks;
}

/** How long `date` is under `pattern`, in minutes: 0 for a day not worked. */
export const lengthUnder = (
  pattern: Pick<WorkingPattern, "from" | "weeks" | "minutes">,
  date: string,
) =>
  pattern.minutes[weekOfCycle(pattern, date) * 7 + isoWeekdayOf(date) - 1] ?? 0;

/** `minutes` as the cycle's weeks, each seven lengths, Monday first. */
export const weeksOf = (minutes: readonly number[]) =>
  Array.from({ length: Math.ceil(minutes.length / 7) }, (_, week) =>
    minutes.slice(week * 7, week * 7 + 7),
  );

/** The total of `lengths`, in minutes. */
export const totalOf = (lengths: readonly number[]) =>
  lengths.reduce((total, length) => total + length, 0);

/**
 * A length as the pattern's grid says it: "7h 30m", "8h", or "–" for a
 * day not worked.
 */
export const lengthText = (minutes: number) =>
  minutes === 0 ? "–" : durationText(minutes);

/**
 * A length as typed: `7h30`, `7h 30m`, `7:30`, `7.5` or `7`; empty, `0`
 * or `–` for a day not worked. Nothing when it isn't one, or is more than
 * a day.
 */
export function parseLength(text: string): number | null {
  const typed = text.trim().toLowerCase().replace(/\s+/g, "");
  if (typed === "" || typed === "0" || typed === "-" || typed === "–") return 0;
  let minutes: number;
  const clock = /^(\d{1,2})(?:[:h](\d{1,2})m?)?h?$/.exec(typed);
  const decimal = /^(\d{1,2})?\.(\d{1,2})h?$/.exec(typed);
  const minutesOnly = /^(\d{1,2})m$/.exec(typed);
  if (clock) {
    const rest = Number(clock[2] ?? 0);
    if (rest >= 60) return null;
    minutes = Number(clock[1]) * 60 + rest;
  } else if (decimal) {
    minutes = Math.round(Number(`${decimal[1] ?? 0}.${decimal[2]}`) * 60);
  } else if (minutesOnly) {
    minutes = Number(minutesOnly[1]);
    if (minutes >= 60) return null;
  } else {
    return null;
  }
  return minutes > dayMinutes ? null : minutes;
}

/** Day numbers 0 to 6 in words, runs of three or more as "Mon–Thu". */
function runsText(days: readonly number[]) {
  const parts: string[] = [];
  for (let i = 0; i < days.length;) {
    let j = i;
    while (j + 1 < days.length && days[j + 1] === days[j]! + 1) j++;
    parts.push(
      j - i >= 2
        ? `${weekdayNames[days[i]!]}–${weekdayNames[days[j]!]}`
        : days
            .slice(i, j + 1)
            .map((day) => weekdayNames[day])
            .join(", "),
    );
    i = j + 1;
  }
  return parts.join(", ");
}

/**
 * A pattern in a line: "Mon–Thu, 7h 30m a day · 30h a week", "Tue–Sat ·
 * 38h a week" where the days differ, or "2-week cycle · 30h a week on
 * average".
 */
export function patternText({
  weeks,
  minutes,
}: Pick<WorkingPattern, "weeks" | "minutes">) {
  const perWeek = durationText(Math.round(totalOf(minutes) / weeks));
  if (weeks > 1) return `${weeks}-week cycle · ${perWeek} a week on average`;
  const worked = minutes.flatMap((length, day) => (length > 0 ? [day] : []));
  const lengths = new Set(worked.map((day) => minutes[day]!));
  const days = runsText(worked);
  return lengths.size === 1
    ? `${days}, ${durationText([...lengths][0]!)} a day · ${perWeek} a week`
    : `${days} · ${perWeek} a week`;
}

/**
 * Why a pattern can't be saved: it has no date (`noDate`), comes into
 * force before the Start date (`beforeStartDate`) or on a date another of
 * the Worker's already does (`dateTaken`), its cycle isn't 1 to 4 weeks of
 * 7 days (`badCycle`), a length isn't 0 to 24h in whole minutes
 * (`invalidLength`), or no day is worked (`noDayWorked`).
 */
export type PatternProblem =
  | "noDate"
  | "beforeStartDate"
  | "dateTaken"
  | "badCycle"
  | "invalidLength"
  | "noDayWorked";

/**
 * What's wrong with a pattern of `weeks` and `minutes` from `from`, for a
 * Worker who started on `startDate` and has patterns from `takenDates`
 * (leave out the one being edited), each problem once, in the order the
 * dialog lists them. Nothing when it may be saved. A length typed that
 * isn't one is `null`.
 */
export function patternProblems(
  {
    from,
    weeks,
    minutes,
  }: { from: string; weeks: number; minutes: readonly (number | null)[] },
  {
    startDate,
    takenDates,
  }: { startDate: string; takenDates: readonly string[] },
): PatternProblem[] {
  const problems: PatternProblem[] = [];
  if (from === "") problems.push("noDate");
  else if (from < startDate) problems.push("beforeStartDate");
  else if (takenDates.includes(from)) problems.push("dateTaken");
  if (
    !Number.isInteger(weeks) ||
    weeks < 1 ||
    weeks > maxWeeks ||
    minutes.length !== weeks * 7
  ) {
    problems.push("badCycle");
  }
  const invalid = minutes.some(
    (length) =>
      length === null ||
      !Number.isInteger(length) ||
      length < 0 ||
      length > dayMinutes,
  );
  if (invalid) problems.push("invalidLength");
  else if (minutes.every((length) => length === 0)) {
    problems.push("noDayWorked");
  }
  return problems;
}

/** Each problem in words, as the dialog lists them, with the Start date's. */
export const patternProblemText = (
  problem: PatternProblem,
  startDate: string,
) =>
  ({
    noDate: "Choose the date it comes into force.",
    beforeStartDate: `It can’t come into force before their Start date, ${formatDate(startDate)}.`,
    dateTaken:
      "They already have a Working pattern from that date: edit that one.",
    badCycle: "A cycle runs for 1 to 4 weeks.",
    invalidLength:
      "Give each day a length such as 7h30, 7:30 or 7.5, up to 24h, or leave it empty.",
    noDayWorked:
      "At least one day needs a length. A Worker who doesn’t work has Time off or a Leaving date.",
  })[problem];

/** The fields of the dialog that adds or changes one, by where each problem shows. */
export const patternFields = ["from", "minutes"] as const;

/**
 * What's wrong with a pattern about to be sent, by field, from the form's own
 * `values`: `minutes` is each day's length, one that isn't a length left empty.
 */
export function patternErrors(
  values: Record<string, string>,
  worker: Parameters<typeof patternProblems>[1],
): Partial<Record<(typeof patternFields)[number], string>> {
  const { from = "", weeks, minutes = "" } = values;
  const errors: ReturnType<typeof patternErrors> = {};
  for (const problem of patternProblems(
    {
      from,
      weeks: Number(weeks),
      minutes: minutes
        .split(",")
        .map((length) => (length === "" ? null : Number(length))),
    },
    worker,
  )) {
    const field = ["noDate", "beforeStartDate", "dateTaken"].includes(problem)
      ? "from"
      : "minutes";
    errors[field] ??= patternProblemText(problem, worker.startDate);
  }
  return errors;
}

/** As its toasts name it: "Kenji Sato’s Working pattern from 7 Sep 2026". */
export const patternName = (workerName: string, from: string) =>
  `${workerName}’s Working pattern${isIsoDate(from) ? ` from ${formatDate(from)}` : ""}`;

/** Where a pattern stands on a day: in force, still to come, or past. */
export type PatternStatus = "In force" | "Coming" | "Past";

/** Where `pattern`, one of `patterns`, stands on `today`. */
export function patternStatus(
  patterns: readonly { from: string }[],
  pattern: { from: string },
  today: string,
): PatternStatus {
  if (pattern.from > today) return "Coming";
  const next = nextAfter(patterns, pattern);
  return next === undefined || next.from > today ? "In force" : "Past";
}

/** A pattern's Change, as the tab gets it, `at` an ISO timestamp. */
export interface PatternChange {
  kind: string;
  by: { id: string; name: string };
  at: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
}

/**
 * What `change` to a pattern did, by whom and when: "Added by Tom
 * Hughes, 15 Jun 2026, 09:05", "Moved to 13 Apr 2026 and its days changed by …",
 * "Removed by …".
 */
export function patternChangeText(change: PatternChange) {
  const { before, after } = change;
  const by = said`by ${change.by.name}, ${exactly(change.at)}`;
  if (change.kind === "added" || before === null) return said`Added ${by}`;
  if (after.removed === true) return said`Removed ${by}`;
  const parts = [
    typeof after.from === "string" ? `Moved to ${formatDate(after.from)}` : "",
    "minutes" in after || "weeks" in after ? "days changed" : "",
  ].filter((part) => part !== "");
  const what = parts.join(" and its ");
  return said`${what.charAt(0).toUpperCase()}${what.slice(1)} ${by}`;
}
