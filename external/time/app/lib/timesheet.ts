/**
 * A Timesheet's Stretches as the pages and the data share them (ADR 0077):
 * wall-clock `HH:MM` on the Worker's own clock with no zone, a night
 * shift's end before its start being on the next day; the time each works,
 * the Breaks between them, and what refuses them. Pure and client-safe.
 */
import type { TimesheetStretch } from "@poc/events";

import {
  addDays,
  dayNumber,
  isIsoDate,
  isoFrom,
  isoWeekdayOf,
  partsOf,
} from "./days.ts";
import { halfDayMinutes } from "./time-off.ts";

/** One unbroken spell of work starting on a day of a Timesheet. */
export type Stretch = TimesheetStretch;

/** A day of a Timesheet's Stretches, as the days beside one are checked. */
export interface DayOfStretches {
  date: string;
  stretches: readonly Stretch[];
}

const minutesPerDay = 24 * 60;

/** Whether `value` is a time on a wall clock, `00:00` to `23:59`. */
export const isClockTime = (value: string) =>
  /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value);

/** `HH:MM` as minutes after midnight. */
const minutesOf = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Whether `stretch` ends on the day after it starts: its end at or before its start. */
export const endsNextDay = ({ start, end }: Stretch) =>
  minutesOf(end) <= minutesOf(start);

/** The time `stretch` works, in minutes: its wall-clock length, a whole day at most. */
export const minutesWorked = (stretch: Stretch) =>
  minutesOf(stretch.end) -
  minutesOf(stretch.start) +
  (endsNextDay(stretch) ? minutesPerDay : 0);

/** The time `stretches` work between them, in minutes. */
export const totalWorked = (stretches: readonly Stretch[]) =>
  stretches.reduce((total, stretch) => total + minutesWorked(stretch), 0);

/** A Stretch as the pages say it: "09:00–17:30", or "22:00–06:00 (+1)". */
export const stretchText = (stretch: Stretch) =>
  `${stretch.start}–${stretch.end}${endsNextDay(stretch) ? " (+1)" : ""}`;

/** What a day holds, as the pages say it: its Stretches, "Not worked", or "Nothing". */
export const recordText = ({
  stretches,
  notWorked,
}: {
  stretches: readonly Stretch[];
  notWorked: boolean;
}) =>
  notWorked
    ? "Not worked"
    : stretches.length > 0
      ? stretches.map(stretchText).join(", ")
      : "Nothing";

/** Minutes as the pages say them: "7h 45m", "8h" or "45m". */
export function durationText(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0 && rest > 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/**
 * A day's Expected, in minutes: its `length` less the Half days Standing
 * Time off takes of it (`off`), each its share by `halfDayMinutes`, so the
 * morning takes any odd minute. Nothing (`null`) for a day with no length,
 * a Holiday, Closure or day not worked, or with both halves off.
 */
export function expectedOf(
  length: number,
  off: { morning: boolean; afternoon: boolean },
): number | null {
  const halves = halfDayMinutes(length);
  const left =
    (off.morning ? 0 : halves.morning) + (off.afternoon ? 0 : halves.afternoon);
  return left > 0 ? left : null;
}

/** `stretch` on `date` as minutes from 1970-01-01, from its start to its end. */
const spanOf = (date: string, stretch: Stretch) => {
  const from = dayNumber(date) * minutesPerDay + minutesOf(stretch.start);
  return { from, to: from + minutesWorked(stretch) };
};

/** `stretches` in order of their starts, as a day keeps them. */
export const inOrder = (stretches: readonly Stretch[]) =>
  [...stretches].sort((a, b) => minutesOf(a.start) - minutesOf(b.start));

/**
 * The Break between each of a day's Stretches and the next, in order of
 * their starts, in minutes, or `overlaps` where the next starts before the
 * one before it ends, so there's no Break: one fewer than the Stretches.
 * Every Stretch starts on the day, so only an end runs past midnight.
 */
export function breaksOf(
  stretches: readonly Stretch[],
): (number | "overlaps")[] {
  const spans = inOrder(stretches).map((stretch) =>
    spanOf("1970-01-01", stretch),
  );
  return spans.slice(1).map((next, i) => {
    const gap = next.from - spans[i]!.to;
    return gap < 0 ? "overlaps" : gap;
  });
}

/**
 * Why the Stretches of the day `date` can't be saved, beside the days
 * `around` it (the day before's may run past midnight into it, and its own
 * into the day after's): one of 24 hours or more (`tooLong`), or two that
 * overlap (`overlaps`). Nothing when they can.
 */
export function stretchesProblem(
  date: string,
  stretches: readonly Stretch[],
  around: readonly DayOfStretches[] = [],
): "tooLong" | "overlaps" | undefined {
  if (stretches.some((stretch) => minutesWorked(stretch) >= minutesPerDay)) {
    return "tooLong";
  }
  const own = stretches.map((stretch) => spanOf(date, stretch));
  const others = around.flatMap((day) =>
    day.stretches.map((stretch) => spanOf(day.date, stretch)),
  );
  const overlap = (
    a: { from: number; to: number },
    b: { from: number; to: number },
  ) => a.from < b.to && b.from < a.to;
  for (const [i, span] of own.entries()) {
    if (own.slice(i + 1).some((other) => overlap(span, other))) {
      return "overlaps";
    }
    if (others.some((other) => overlap(span, other))) return "overlaps";
  }
  return undefined;
}

/**
 * Whether a save at `now` of the day `date`, which holds `before`, is a
 * Correction (ADR 0080): the day had a record, Stretches or Not worked,
 * and it's 12:00 UTC the day after or later, when it could turn Missing.
 * A first record, however late, and a change before that line are entry.
 */
export function isCorrection(
  date: string,
  before: { stretches: readonly Stretch[]; notWorked: boolean },
  now: Date,
) {
  const recorded = before.notWorked || before.stretches.length > 0;
  return recorded && now >= new Date(`${addDays(date, 1)}T12:00:00Z`);
}

/** The Monday of the week `date` falls in: weeks start on Monday. */
export const mondayOf = (date: string) => addDays(date, 1 - isoWeekdayOf(date));

/** What a Week sheet shows: the week from a Monday, or a month (`YYYY-MM`). */
export type Period =
  { view: "week"; monday: string } | { view: "month"; month: string };

const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/**
 * The Period a Week sheet's query asks for: `?month=YYYY-MM`, or the week
 * of `?week=`'s day, else the week `today` falls in.
 */
export function periodOf(search: URLSearchParams, today: string): Period {
  const month = search.get("month") ?? "";
  if (isMonth(month)) return { view: "month", month };
  const week = search.get("week") ?? "";
  return { view: "week", monday: mondayOf(isIsoDate(week) ? week : today) };
}

/** The first and last day `period` shows. */
export function periodDays(period: Period) {
  if (period.view === "week") {
    return { from: period.monday, to: addDays(period.monday, 6) };
  }
  const { year, month } = partsOf(`${period.month}-01`);
  return { from: `${period.month}-01`, to: isoFrom(year, month + 1, 0) };
}

/** `period` moved a week or a month back (`-1`) or forward (`1`). */
export function periodMoved(period: Period, by: -1 | 1): Period {
  if (period.view === "week") {
    return { view: "week", monday: addDays(period.monday, 7 * by) };
  }
  const { year, month } = partsOf(`${period.month}-01`);
  return { view: "month", month: isoFrom(year, month + by, 1).slice(0, 7) };
}

/**
 * `period` shown as the other view: a week as the month its Monday is in,
 * a month as the week its first day is in.
 */
export const periodSwitched = (period: Period): Period =>
  period.view === "week"
    ? { view: "month", month: period.monday.slice(0, 7) }
    : { view: "week", monday: mondayOf(`${period.month}-01`) };

/** `period` as a Week sheet's query: `week=…` or `month=…`. */
export const periodQuery = (period: Period) =>
  period.view === "week" ? `week=${period.monday}` : `month=${period.month}`;

/** Why a save of a day was refused, as the Week sheet says it. */
export type SaveDayRefusal =
  | "workerNotFound"
  | "readOnly"
  | "notADate"
  | "notYet"
  | "notATime"
  | "stretchesAndNotWorked"
  | "tooLong"
  | "overlaps"
  | "stale"
  | "reasonNeeded"
  | "beforeStartDate"
  | "afterLeavingDate";

/** Each refusal, as the open row says it. */
export const saveDayMessages = {
  workerNotFound: "This timesheet can’t be found.",
  readOnly: "This timesheet is read-only.",
  notADate: "That isn’t a day.",
  notYet: "This day hasn’t happened yet.",
  notATime: "Give each start and end as a time, HH:MM.",
  stretchesAndNotWorked: "A day not worked has no stretches.",
  tooLong: "A stretch must be shorter than 24 hours.",
  overlaps: "Two stretches overlap. Change one so they don’t.",
  stale: "This day changed while you were editing it. Look again and redo it.",
  reasonNeeded: "Say why you’re changing this day.",
  beforeStartDate: "This day is before the worker’s start date.",
  afterLeavingDate: "This day is after the worker’s leaving date.",
} as const satisfies Record<SaveDayRefusal, string>;

/** Why Same as <day> was refused, as the Week sheet says it. */
export const sameAsMessages = {
  ...saveDayMessages,
  recorded: "This day is already recorded.",
  nothingToCopy: "That day has nothing recorded to copy.",
} as const satisfies Record<
  SaveDayRefusal | "recorded" | "nothingToCopy",
  string
>;
