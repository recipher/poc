/**
 * Blocks, as an Arrival's leave and a Type counted per Leave year share
 * them: one unbroken run of Standing Time off of one Type. Pure and
 * client-safe.
 */
import { type DayCount, isCharged } from "./day-counts.ts";
import { addDays } from "./days.ts";
import type { TimeOffSpan } from "./time-off.ts";
import { dayOf, type WorkingCalendar } from "./working-days.ts";

/**
 * One Block: its first and last days, ISO, inclusive, the Half days at
 * its ends, and its `days`, those charged in it: its Working days, a Half
 * day at either end counting half, Holidays and Closures nothing; or for a
 * Type in calendar days, those its pieces cover that its Day count counts.
 */
export interface Block extends TimeOffSpan {
  days: number;
}

/** A half of a day: 0 its morning, 1 its afternoon. */
interface Half {
  day: string;
  half: 0 | 1;
}

/** Which halves of a day are covered: its morning, its afternoon. */
type Halves = [boolean, boolean];

/**
 * The halves of each day `pieces` cover, by day. With a `dayCount`, for a
 * Type in calendar days, which has no Half days, each is whole.
 */
export function coveredBy(
  pieces: readonly TimeOffSpan[],
  dayCount?: DayCount,
): Map<string, Halves> {
  const covered = new Map<string, Halves>();
  for (const { firstDay, lastDay, startsAfternoon, endsMorning } of pieces) {
    for (let day = firstDay; day <= lastDay; day = addDays(day, 1)) {
      const halves = covered.get(day) ?? [false, false];
      if (dayCount || !(day === firstDay && startsAfternoon)) halves[0] = true;
      if (dayCount || !(day === lastDay && endsMorning)) halves[1] = true;
      covered.set(day, halves);
    }
  }
  return covered;
}

/**
 * The days charged in `pieces`, the Standing Time off of one Type, no day
 * twice, and how much of each: whole, or a Half day.
 */
export const chargedIn = (
  pieces: readonly TimeOffSpan[],
  calendar: WorkingCalendar,
  dayCount: DayCount | undefined,
): { date: string; amount: number }[] =>
  [...coveredBy(pieces, dayCount)].flatMap(([date, halves]) =>
    isCharged(calendar, date, dayCount)
      ? [{ date, amount: halves.filter(Boolean).length / 2 }]
      : [],
  );

/**
 * The Blocks `pieces` make, the Standing Time off of one Type, earliest
 * first, by the Worker's Working days in `calendar`. Days that aren't
 * Working days, Holidays and Closures among them, join a Block's parts,
 * and touching or overlapping pieces make one; a Working day or a Half
 * day of one left uncovered between two pieces breaks them, so Time off
 * of another Type on a Working day does. Leave years don't cut them. In
 * calendar days, by `dayCount`, they join and break the same way, and only
 * their length differs: a weekend between two pieces, left out, isn't
 * charged.
 */
export function blocksOf(
  pieces: readonly TimeOffSpan[],
  calendar: WorkingCalendar,
  dayCount?: DayCount,
): Block[] {
  if (pieces.length === 0) return [];
  const covered = coveredBy(pieces, dayCount);
  let from = pieces[0]!.firstDay;
  let to = pieces[0]!.lastDay;
  for (const { firstDay, lastDay } of pieces) {
    if (firstDay < from) from = firstDay;
    if (lastDay > to) to = lastDay;
  }
  const blocks: Block[] = [];
  let start: Half | undefined;
  let end: Half | undefined;
  let days = 0;
  const close = () => {
    if (start && end) {
      blocks.push({
        firstDay: start.day,
        lastDay: end.day,
        startsAfternoon: start.half === 1,
        endsMorning: end.half === 0,
        days,
      });
    }
    start = undefined;
    end = undefined;
    days = 0;
  };
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const halves = covered.get(day);
    const charged = isCharged(calendar, day, dayCount);
    if (dayOf(calendar, day).kind !== "working") {
      // Not a Working day: it keeps a Block unbroken, and is part of
      // one only where a piece covers it, wholly.
      if (halves) {
        start ??= { day, half: 0 };
        end = { day, half: 1 };
        if (charged) days += 1;
      }
      continue;
    }
    for (const half of [0, 1] as const) {
      if (halves?.[half]) {
        start ??= { day, half };
        end = { day, half };
        if (charged) days += 0.5;
      } else {
        close();
      }
    }
  }
  close();
  return blocks;
}
