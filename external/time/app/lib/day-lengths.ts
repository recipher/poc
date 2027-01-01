/**
 * Time off's days drawn and worded by their length (ADR 0086): what each
 * day of a span is and what it costs, as the request form's and Team's
 * columns draw it, and the sentence the Time off dialog says it in. Pure
 * and client-safe.
 */
import { formatDate } from "@poc/ui/lib/date";
import { isoWeekdays } from "@poc/ui/lib/working-weeks";

import { restDayName } from "./day-counts.ts";
import { addDays, dayNumber, isoWeekdayOf } from "./days.ts";
import { daysText, hoursText } from "./policies.ts";
import { halvesOn, type CountedDay, type TimeOffSpan } from "./time-off.ts";
import { byUnit, type Unit } from "./unit-facts.ts";
import { dayLengthOf, dayOf, type WorkingCalendar } from "./working-days.ts";

export interface SpanDay {
  date: string;
  /** The day's length in minutes, whatever is taken of it. */
  length: number;
  amount: number;
  /** What it costs in minutes, a Half day its half. */
  minutes: number;
  half?: "morning" | "afternoon";
  notCounted?: string;
}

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

const isWeekend = (calendar: WorkingCalendar, date: string) =>
  !calendar.workingWeek.includes(isoWeekdayOf(date));

export const columnDaysOf = (
  calendar: WorkingCalendar,
  days: readonly SpanDay[],
) =>
  days.filter(
    ({ date, notCounted }) => !notCounted || !isWeekend(calendar, date),
  );

const weekdayOf = (date: string) =>
  formatDate(date, { weekday: true, year: false }).split(" ")[0]!;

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
    calendarDays: () => leftOutSentence(calendar, days),
  });
}

/**
 * What `daysSentence` says in calendar days: only the days the leave holds
 * and doesn't count, a Holiday by its date and name, and the rest by date,
 * or where there are several of one weekday, by how many: "Not counted: 2
 * Sundays, Mon 31 Aug (Summer Bank Holiday)."
 */
function leftOutSentence(calendar: WorkingCalendar, days: readonly SpanDay[]) {
  const out = days.filter(({ notCounted }) => notCounted);
  if (out.length === 0) return undefined;
  const holidays = out.flatMap(({ date }) => {
    const day = dayOf(calendar, date);
    return day.kind === "holiday" ? [{ date, name: day.name }] : [];
  });
  const others = out.filter(
    ({ date }) => !holidays.some((holiday) => holiday.date === date),
  );
  const byWeekday = isoWeekdays.flatMap((weekday) => {
    const its = others.filter(({ date }) => isoWeekdayOf(date) === weekday);
    return its.length > 1
      ? [`${its.length} ${restDayName(weekday)}s`]
      : its.map(({ date }) => formatDate(date, { weekday: true, year: false }));
  });
  const named = holidays.map(
    ({ date, name }) =>
      `${formatDate(date, { weekday: true, year: false })} (${name})`,
  );
  return `Not counted: ${[...byWeekday, ...named].join(", ")}.`;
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
          ({ date, notCounted }) =>
            `${formatDate(date, { weekday: true, year: false })}, ${notCounted}`,
        )
        .join("; ")}.`;
}

export const dayCostText = ({ amount, minutes }: SpanDay, unit: Unit) =>
  byUnit(unit, {
    days: () => daysText(amount),
    hours: () => hoursText(minutes),
    weeks: () => daysText(amount),
    calendarDays: () => daysText(amount),
  });
