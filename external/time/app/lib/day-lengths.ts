/**
 * Time off's days drawn and worded by their length (ADR 0086): what each
 * day of a span is and what it costs, as the request form's and Team's
 * columns draw it, and the sentence the Time off dialog says it in. Pure
 * and client-safe.
 */
import { addDays, dayNumber, isoWeekdayOf, weekdayShortText } from "./days.ts";
import { byUnit, daysText, hoursText, type Unit } from "./policies.ts";
import { halvesOn, type CountedDay, type TimeOffSpan } from "./time-off.ts";
import { dayLengthOf, dayOf, type WorkingCalendar } from "./working-days.ts";

/** One day of a span, as its column and sentence show it. */
export interface SpanDay {
  date: string;
  /** The day's length in minutes, whatever is taken of it. */
  length: number;
  /** What it counts: 1, 0.5 for a Half day, 0 when not counted. */
  amount: number;
  /** What it costs in minutes, a Half day its half. */
  minutes: number;
  /** The half taken, for a Half day. */
  half?: "morning" | "afternoon";
  /** Why it isn't counted, when it isn't. */
  notCounted?: string;
}

/**
 * Each day from `span`'s first to its last, by `calendar`: what it is and
 * what `counted`, the Time off's counted days, make it cost. A day with no
 * counted row says why: a day the Worker doesn't work, a Holiday or
 * Closure by name, or "not counted here" for one other Time off holds.
 */
export function spanDaysOf(
  calendar: WorkingCalendar,
  span: TimeOffSpan,
  counted: readonly CountedDay[],
): SpanDay[] {
  const days: SpanDay[] = [];
  const count = dayNumber(span.lastDay) - dayNumber(span.firstDay) + 1;
  for (let index = 0; index < count; index++) {
    const date = addDays(span.firstDay, index);
    const row = counted.find((day) => day.date === date);
    const length = dayLengthOf(calendar, date);
    if (row) {
      const { morning, afternoon } = halvesOn(span, date);
      const half =
        row.amount === 0.5
          ? morning && !afternoon
            ? ("morning" as const)
            : ("afternoon" as const)
          : undefined;
      days.push({
        date,
        // A day counted under a calendar since changed keeps its own length.
        length: length || (half ? row.minutes * 2 : row.minutes),
        amount: row.amount,
        minutes: row.minutes,
        ...(half ? { half } : {}),
      });
      continue;
    }
    days.push({
      date,
      length,
      amount: 0,
      minutes: 0,
      notCounted: notCountedWhy(calendar, date),
    });
  }
  return days;
}

/** Why `date` isn't counted, by `calendar`. */
function notCountedWhy(calendar: WorkingCalendar, date: string) {
  const day = dayOf(calendar, date);
  switch (day.kind) {
    case "weekend":
      return isWeekend(calendar, date) ? "weekend" : "not a Working day";
    case "holiday":
      return day.name;
    case "closure":
      return day.name ?? "Closure";
    case "working":
      return "not counted here";
  }
}

/** Whether `date` falls outside `calendar`'s Working week: its weekend. */
const isWeekend = (calendar: WorkingCalendar, date: string) =>
  !calendar.workingWeek.includes(isoWeekdayOf(date));

/**
 * The days a span's columns draw: every day but a weekend day it doesn't
 * count.
 */
export const columnDaysOf = (
  calendar: WorkingCalendar,
  days: readonly SpanDay[],
) =>
  days.filter(
    ({ date, notCounted }) => !notCounted || !isWeekend(calendar, date),
  );

/** A day's weekday in short: "Mon". */
const weekdayOf = (date: string) => weekdayShortText(date).split(" ")[0]!;

/**
 * What Time off of `typeName` counted in `unit` says of its days, in a
 * sentence: in hours each day's ("Mon 8h, Tue 4h (morning)"), or "5
 * Working days of 7h 30m" when every day is whole and alike, then the
 * days it doesn't count outside the weekend ("Not counted: Fri 28 Aug,
 * not a Working day"); in days, that each Working day is one, however
 * long. Nothing in weeks, or for no days.
 */
export function daysSentence(
  typeName: string,
  unit: Unit,
  calendar: WorkingCalendar,
  days: readonly SpanDay[],
): string | undefined {
  return byUnit(unit, {
    days: () =>
      `${typeName} counts in days: each Working day is one, however long.`,
    hours: () => hoursSentence(calendar, days),
    weeks: () => undefined,
    calendarDays: () => undefined,
  });
}

/** What `daysSentence` says in hours. */
function hoursSentence(calendar: WorkingCalendar, days: readonly SpanDay[]) {
  const counted = days.filter(({ notCounted }) => !notCounted);
  if (counted.length === 0) return undefined;
  const first = counted[0]!;
  const alike =
    counted.length > 1 &&
    counted.every(({ minutes, half }) => !half && minutes === first.minutes);
  const each = alike
    ? `${counted.length} Working days of ${hoursText(first.minutes)}`
    : counted
        .map(
          ({ date, minutes, half }) =>
            `${weekdayOf(date)} ${hoursText(minutes)}${half ? ` (${half})` : ""}`,
        )
        .join(", ");
  const skipped = columnDaysOf(calendar, days).filter(
    ({ notCounted }) => notCounted,
  );
  return skipped.length === 0
    ? `${each}.`
    : `${each}. Not counted: ${skipped
        .map(
          ({ date, notCounted }) => `${weekdayShortText(date)}, ${notCounted}`,
        )
        .join("; ")}.`;
}

/** What a day costs in `unit`, as its column heads it: "8h", "0.5 days". */
export const dayCostText = ({ amount, minutes }: SpanDay, unit: Unit) =>
  byUnit(unit, {
    days: () => daysText(amount),
    hours: () => hoursText(minutes),
    weeks: () => daysText(amount),
    calendarDays: () => daysText(amount),
  });
