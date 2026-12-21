/**
 * Blocks, as an Arrival's leave and a Type counted per Leave year share
 * them: one unbroken run of Standing Time off of one Type. Pure and
 * client-safe.
 */
import { addDays } from "./days.ts";
import type { TimeOffSpan } from "./time-off.ts";
import { dayOf, type WorkingCalendar } from "./working-days.ts";

/**
 * One Block: its first and last days, ISO, inclusive, the Half days at
 * its ends, and its `days`, the Working days in it, a Half day at either
 * end counting half, Holidays and Closures nothing.
 */
export interface Block extends TimeOffSpan {
  days: number;
}

/** A half of a day: 0 its morning, 1 its afternoon. */
interface Half {
  day: string;
  half: 0 | 1;
}

/**
 * The Blocks `pieces` make, the Standing Time off of one Type, earliest
 * first, by the Worker's Working days in `calendar`. Days that aren't
 * Working days, Holidays and Closures among them, join a Block's parts,
 * and touching or overlapping pieces make one; a Working day or a Half
 * day of one left uncovered between two pieces breaks them, so Time off
 * of another Type on a Working day does. Leave years don't cut them.
 */
export function blocksOf(
  pieces: readonly TimeOffSpan[],
  calendar: WorkingCalendar,
): Block[] {
  if (pieces.length === 0) return [];
  // The halves the pieces cover, by day: [morning, afternoon].
  const covered = new Map<string, [boolean, boolean]>();
  let from = pieces[0]!.firstDay;
  let to = pieces[0]!.lastDay;
  for (const { firstDay, lastDay, startsAfternoon, endsMorning } of pieces) {
    if (firstDay < from) from = firstDay;
    if (lastDay > to) to = lastDay;
    for (let day = firstDay; day <= lastDay; day = addDays(day, 1)) {
      const halves = covered.get(day) ?? [false, false];
      if (!(day === firstDay && startsAfternoon)) halves[0] = true;
      if (!(day === lastDay && endsMorning)) halves[1] = true;
      covered.set(day, halves);
    }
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
    if (dayOf(calendar, day).kind !== "working") {
      // Not a Working day: it keeps a Block unbroken, and is part of
      // one only where a piece covers it, wholly.
      if (halves) {
        start ??= { day, half: 0 };
        end = { day, half: 1 };
      }
      continue;
    }
    for (const half of [0, 1] as const) {
      if (halves?.[half]) {
        start ??= { day, half };
        end = { day, half };
        days += 0.5;
      } else {
        close();
      }
    }
  }
  close();
  return blocks;
}
