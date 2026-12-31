/**
 * A Worker's Working days (ADR 0066): their Country's Working week, less
 * their Country's and Region's Holidays and the Closures of the Legal
 * Entity of their Pay group (wherever it is), plus its Worked Holidays only
 * when its Country is the Worker's (ADR 0082), so a Misassigned Worker
 * keeps its Closures but not its Worked Holidays. None for a Worker in no
 * Pay group, or while their Pay group or Legal Entity is Archived; never
 * their Account's. A year with no Country-year held goes by the Working
 * week and Closures alone. When their Holidays float (ADR 0078), every one
 * of them is a Working day, Worked or not, and only the Closures are taken
 * away.
 *
 * Pure and client-safe: a loader builds a Worker's `WorkingCalendar` from
 * the Copies, which is plain data, and the pages read each day of it with
 * `dayOf`.
 */
import type { Closure, SnapshotHoliday } from "@poc/events";
import { type IsoWeekday, mondayToFriday } from "@poc/ui/lib/working-weeks";

import { addDays, isoWeekdayOf } from "./days.ts";
import {
  lengthUnder,
  patternOn,
  type WorkingPattern,
} from "./working-patterns.ts";

/** What a Worker's Working days are made from, as Time's Copies hold it. */
export interface WorkingCalendarInput {
  worker: { country: string; region: string | null };
  /**
   * The Legal Entity of their Pay group, from the Copies, or `null` when
   * they're in no Pay group, Time doesn't hold it or its Legal Entity, or
   * either is Archived. An EOR worker's is their Employer of record.
   */
  legalEntity: {
    country: string;
    closures: readonly Closure[];
    /** The dates of the Holidays it works. */
    workedHolidays: readonly string[];
  } | null;
  /** Their Country's Working week (`heldWorkingWeek`). */
  workingWeek: readonly IsoWeekday[];
  /** Whether their Effective Policy makes their Holidays Floating. */
  holidaysFloat: boolean;
  /**
   * How long their Effective Policy's Standard day is, in minutes: 8h
   * where not given.
   */
  standardDay?: number;
  /** The Country-years held for the years wanted, of any Country. */
  countryYears: readonly {
    country: string;
    year: number;
    holidays: readonly SnapshotHoliday[];
  }[];
  /**
   * Their Working patterns, if any: in force on a date, one decides
   * which days are Working days and how long each is, in place of the
   * Working week.
   */
  patterns?: readonly WorkingPattern[];
}

/** A Worker's Working days, as plain data a loader can send. */
export interface WorkingCalendar {
  workingWeek: IsoWeekday[];
  /** Their Holidays' names, by the date each is observed on. */
  holidays: Record<string, string>;
  /** Their Legal Entity's Closures' names, if any, by date. */
  closures: Record<string, string | null>;
  /** The Holidays their Legal Entity works, by date: Working days after all. */
  workedHolidays: Record<string, string>;
  /** Their Holidays' names, by date, when they float: Working days, every one. */
  floatingHolidays: Record<string, string>;
  /** Their Working patterns, if they have any. */
  patterns?: WorkingPattern[];
  /**
   * How long each of their Working days is, in minutes: their Effective
   * Policy's Standard day, 8h where not given.
   */
  standardDay?: number;
  /**
   * The calendar years, first and last, it holds Holidays of: for a page
   * that may be asked of a day past them (`useCalendarFor`).
   */
  years?: readonly [first: number, last: number];
}

/** What a day is for a Worker. */
export type Day =
  | {
      kind: "working";
      /** The Holiday it is, which the Worker's Legal Entity works. */
      workedHoliday?: string;
      /** The Holiday it is, which floats for the Worker. */
      floatingHoliday?: string;
    }
  | { kind: "weekend" }
  | { kind: "holiday"; name: string }
  | { kind: "closure"; name: string | null };

/**
 * A Country's Working week from Time's Copies of it (ADR 0122): the `days`
 * of the one at the highest `version`, removed or not, else Monday to
 * Friday. Holidays holds one per Country, so a second is only what Entities
 * announced before it, or the local seed's, at version 0, which Holidays'
 * own outranks; ties go to the highest id, so the answer never hangs on the
 * order read.
 */
export function heldWorkingWeek(
  copies: readonly {
    id: string;
    days: readonly IsoWeekday[];
    version: number;
  }[],
): readonly IsoWeekday[] {
  const [held] = [...copies].sort(
    (a, b) => b.version - a.version || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
  );
  return held ? held.days : mondayToFriday;
}

/** The Worker's Working days from what the Copies hold of them. */
export function workingCalendarOf({
  worker,
  legalEntity,
  workingWeek,
  holidaysFloat,
  standardDay = standardDayMinutes,
  countryYears,
  patterns = [],
}: WorkingCalendarInput): WorkingCalendar {
  const theirs = patterns.length > 0 ? { patterns: [...patterns] } : {};
  const holidays: Record<string, string> = {};
  for (const countryYear of countryYears) {
    if (countryYear.country !== worker.country) continue;
    for (const holiday of countryYear.holidays) {
      const applies =
        holiday.regions.length === 0 ||
        (worker.region !== null && holiday.regions.includes(worker.region));
      if (!applies) continue;
      const date = holiday.observed ?? holiday.date;
      holidays[date] = holidays[date]
        ? `${holidays[date]}, ${holiday.name}`
        : holiday.name;
    }
  }
  const closures = Object.fromEntries(
    (legalEntity?.closures ?? []).map(({ date, name }) => [date, name ?? null]),
  );
  const workedHolidays: Record<string, string> = {};
  if (holidaysFloat) {
    return {
      workingWeek: [...workingWeek],
      holidays: {},
      closures,
      workedHolidays,
      floatingHolidays: holidays,
      standardDay,
      ...theirs,
    };
  }
  if (legalEntity && legalEntity.country === worker.country) {
    for (const date of legalEntity.workedHolidays) {
      const name = holidays[date];
      if (name === undefined) continue;
      workedHolidays[date] = name;
      delete holidays[date];
    }
  }
  return {
    workingWeek: [...workingWeek],
    holidays,
    closures,
    workedHolidays,
    floatingHolidays: {},
    standardDay,
    ...theirs,
  };
}

/**
 * Whether `date` is one the Worker works, before Holidays and Closures:
 * a day the Working pattern in force on it gives a length, or, with none
 * in force, a day of the Working week.
 */
export function worksOn(
  {
    workingWeek,
    patterns = [],
  }: {
    workingWeek: readonly IsoWeekday[];
    patterns?: readonly WorkingPattern[];
  },
  date: string,
): boolean {
  const pattern = patternOn(patterns, date);
  return pattern
    ? lengthUnder(pattern, date) > 0
    : workingWeek.includes(isoWeekdayOf(date));
}

/**
 * The Holiday `date` is for the Worker, by name, whether or not they have it
 * off: their Legal Entity may work it, or it may float.
 */
export const holidayOn = (
  {
    holidays,
    workedHolidays,
    floatingHolidays,
  }: Pick<WorkingCalendar, "holidays" | "workedHolidays" | "floatingHolidays">,
  date: string,
): string | undefined =>
  holidays[date] ?? workedHolidays[date] ?? floatingHolidays[date];

/**
 * What `date` is in `calendar`: a day the Worker doesn't work (`worksOn`)
 * is a weekend day whatever else falls on it, so a Worked Holiday never
 * makes one a Working day; then a Closure, even on a Holiday
 * the Legal Entity works; then a Holiday; otherwise a Working day, saying
 * so when it's a Holiday the Legal Entity works or a Floating one.
 */
export function dayOf(calendar: WorkingCalendar, date: string): Day {
  if (!worksOn(calendar, date)) return { kind: "weekend" };
  if (date in calendar.closures) {
    return { kind: "closure", name: calendar.closures[date] ?? null };
  }
  const holiday = calendar.holidays[date];
  if (holiday !== undefined) return { kind: "holiday", name: holiday };
  const floating = calendar.floatingHolidays[date];
  if (floating !== undefined) {
    return { kind: "working", floatingHoliday: floating };
  }
  const worked = calendar.workedHolidays[date];
  return worked === undefined
    ? { kind: "working" }
    : { kind: "working", workedHoliday: worked };
}

/**
 * The Working days of `calendar` from `from` to `to`, both included, in
 * order: the days `dayOf` says are Working days, so a Worked or Floating
 * Holiday is one and a Holiday or Closure isn't. None when `to` is before
 * `from`. How many is its length; a Half day is the caller's to count.
 */
export function workingDaysBetween(
  calendar: WorkingCalendar,
  from: string,
  to: string,
): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (dayOf(calendar, day).kind === "working") days.push(day);
  }
  return days;
}

/**
 * How long a Standard day is, in minutes, where no Policy says: 8h, as the
 * Default ships, and as the backfill gave every counted day.
 */
export const standardDayMinutes = 480;

/**
 * How long `date` is in `calendar`, in minutes: a Working day's length,
 * net of breaks, under the Working pattern in force on it, or their
 * Standard day with none; 0 for any other day. What counting asks for a
 * day's length, never assuming it.
 */
export function dayLengthOf(calendar: WorkingCalendar, date: string): number {
  if (dayOf(calendar, date).kind !== "working") return 0;
  const pattern = patternOn(calendar.patterns ?? [], date);
  return pattern
    ? lengthUnder(pattern, date)
    : (calendar.standardDay ?? standardDayMinutes);
}
