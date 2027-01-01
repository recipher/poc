/**
 * Who's off, as Team shows it: each Worker "Off today", and last week to the
 * week after next, Monday to Friday, day by day. Pure and client-safe; today is
 * always an argument.
 */
import { addDays, isoWeekdayOf } from "./days.ts";
import type { StandingState } from "./time-off.ts";

/** A Worker off on a day, as `offAmong` gives it. */
export interface DayOffInput {
  date: string;
  workerId: string;
  workerName: string;
  typeId: string;
  typeName: string;
  state: StandingState;
  half: "morning" | "afternoon" | null;
}

/** A Worker off on a day, with their Type's Category colour. */
export interface ShownDayOff {
  workerId: string;
  workerName: string;
  typeName: string;
  colour: number;
  state: StandingState;
  half: "morning" | "afternoon" | null;
}

/** A Worker off today, in their Type's colour. */
export interface OffToday {
  typeName: string;
  colour: number;
}

/**
 * Last week, this week, next week and the week after next, Monday to
 * Friday, and who's off each day.
 */
export interface WhosOff {
  today: string;
  weeks: { date: string; off: ShownDayOff[] }[][];
  /** Today and who's off, where it's a weekend day, which no week holds. */
  weekend: { date: string; off: ShownDayOff[] } | null;
  /** How many Workers are off today, as `offToday` marks them. */
  offToday: number;
}

/**
 * The Monday to Friday of the week before the one `today` falls in, of that
 * week, and of the two after it, a week of dates each.
 */
export function fourWeeksOf(today: string) {
  const monday = addDays(today, 1 - isoWeekdayOf(today));
  return [-7, 0, 7, 14].map((start) =>
    [0, 1, 2, 3, 4].map((day) => addDays(monday, start + day)),
  );
}

/**
 * Who's off on each day of `fourWeeksOf(today)`, from `off`, each in its
 * Type's colour from `colours`; and who's off today, by Worker id, as Time
 * off Approved or Recorded alone marks them, not Requested.
 */
export function whosOffOf(
  off: readonly DayOffInput[],
  today: string,
  colours: Readonly<Record<string, number>>,
): { whosOff: WhosOff; offToday: Record<string, OffToday> } {
  const shown = (day: DayOffInput): ShownDayOff => ({
    workerId: day.workerId,
    workerName: day.workerName,
    typeName: day.typeName,
    colour: colours[day.typeId] ?? 0,
    state: day.state,
    half: day.half,
  });
  const dayOf = (date: string) => ({
    date,
    off: off.filter((day) => day.date === date).map(shown),
  });
  const weeks = fourWeeksOf(today).map((week) => week.map(dayOf));
  const offToday: Record<string, OffToday> = {};
  for (const day of off) {
    if (day.date !== today || day.state === "requested") continue;
    offToday[day.workerId] ??= {
      typeName: day.typeName,
      colour: colours[day.typeId] ?? 0,
    };
  }
  return {
    whosOff: {
      today,
      weeks,
      weekend: isoWeekdayOf(today) > 5 ? dayOf(today) : null,
      offToday: Object.keys(offToday).length,
    },
    offToday,
  };
}

/**
 * A week's `days` with those off all week taken out of them: each Worker off
 * the whole of every day, for one Type in one state. A day they don't work or
 * a Holiday isn't a day off, so a week with one keeps them under its days.
 */
export function allWeekApart(days: WhosOff["weeks"][number]) {
  const sameOn = (one: ShownDayOff) => (other: ShownDayOff) =>
    other.workerId === one.workerId &&
    other.typeName === one.typeName &&
    other.state === one.state &&
    other.half === null;
  const allWeek = (days[0]?.off ?? []).filter((one) =>
    days.every(({ off }) => off.some(sameOn(one))),
  );
  const apart = new Set(allWeek.map(({ workerId }) => workerId));
  return {
    allWeek,
    days: days.map(({ date, off }) => ({
      date,
      off: off.filter(({ workerId }) => !apart.has(workerId)),
    })),
  };
}
