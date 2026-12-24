/**
 * A Worker's Leave years (ADR 0069, ADR 0104, ADR 0106): which one holds a
 * day, which ones a page's `:year` names, and which come before and after.
 * The one place a Leave year is worked out: everything else asks here, and
 * never steps by a calendar year or twelve months to find another. Pure and
 * client-safe; today is always an argument.
 */
import { addDays, isoFrom, partsOf } from "./days.ts";
import type { LeaveYear } from "./policies.ts";

/** A Leave year's first and last days, both inside it. */
export interface LeaveYearBounds {
  start: string;
  end: string;
}

/** One of a Worker's Leave years. */
export interface WorkerLeaveYear {
  /**
   * The calendar year it's named by, as `/my-time-off/:year` addresses it.
   * Another may share it, so its `bounds` say which it is, not this.
   */
  year: number;
  bounds: LeaveYearBounds;
}

/**
 * What a Worker's Leave years are worked out from, as `leaveYearsOf` makes
 * it: plain data, so a page can send it to the browser. Read it only
 * through this module.
 */
export interface WorkerLeaveYears {
  /** When their Effective Policy starts a Leave year. */
  leaveYear: LeaveYear;
  /** Their first day employed. */
  startDate: string;
  /** Each closed Leave year, oldest first: the last is the last closed. */
  closed: readonly LeaveYearBounds[];
}

/**
 * The Leave years of a Worker employed from `startDate`, whose Effective
 * Policy starts them on `leaveYear`, with their `carryOvers` of every Type,
 * each out of a Leave year it closed. Only the Policy decides them today:
 * the Start date and the closed years change none.
 */
export function leaveYearsOf({
  leaveYear,
  startDate,
  carryOvers,
}: {
  leaveYear: LeaveYear;
  startDate: string;
  carryOvers: readonly { yearFirstDay: string; yearLastDay: string }[];
}): WorkerLeaveYears {
  const closed = new Map(
    carryOvers.map(({ yearFirstDay: start, yearLastDay: end }) => [
      `${start} ${end}`,
      { start, end },
    ]),
  );
  return {
    leaveYear,
    startDate,
    closed: [...closed.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([, bounds]) => bounds),
  };
}

/** The Leave year that starts in the calendar year `year`. */
function startingIn(
  { leaveYear: { day, month } }: WorkerLeaveYears,
  year: number,
): WorkerLeaveYear {
  return {
    year,
    bounds: {
      start: isoFrom(year, month, day),
      end: addDays(isoFrom(year + 1, month, day), -1),
    },
  };
}

/** The Leave year that holds `day`. */
export function leaveYearHolding(
  years: WorkerLeaveYears,
  day: string,
): WorkerLeaveYear {
  const its = startingIn(years, partsOf(day).year);
  return day < its.bounds.start ? startingIn(years, its.year - 1) : its;
}

/**
 * The Leave years `year`, a page's `:year`, names, in date order: always
 * one today.
 */
export const leaveYearsNamed = (
  years: WorkerLeaveYears,
  year: number,
): WorkerLeaveYear[] => [startingIn(years, year)];

/** The Leave year before the one with `bounds`. */
export const leaveYearBefore = (
  years: WorkerLeaveYears,
  { start }: LeaveYearBounds,
) => startingIn(years, leaveYearHolding(years, start).year - 1);

/** The Leave year after the one with `bounds`. */
export const leaveYearAfter = (
  years: WorkerLeaveYears,
  { start }: LeaveYearBounds,
) => startingIn(years, leaveYearHolding(years, start).year + 1);

/** The Leave years that hold any of `days`, each once, in date order. */
export function leaveYearsHolding(
  years: WorkerLeaveYears,
  days: readonly string[],
): WorkerLeaveYear[] {
  const held = new Map(
    days.map((day) => {
      const its = leaveYearHolding(years, day);
      return [its.bounds.start, its];
    }),
  );
  return [...held.values()].sort((a, b) =>
    a.bounds.start < b.bounds.start ? -1 : 1,
  );
}

/**
 * The Leave years from the one that holds `first` to the one that holds
 * `last`, in date order: none where that comes before it.
 */
export function leaveYearsBetween(
  years: WorkerLeaveYears,
  first: string,
  last: string,
): WorkerLeaveYear[] {
  const { bounds: to } = leaveYearHolding(years, last);
  const between: WorkerLeaveYear[] = [];
  for (
    let each = leaveYearHolding(years, first);
    each.bounds.start <= to.start;
    each = leaveYearAfter(years, each.bounds)
  ) {
    between.push(each);
  }
  return between;
}

/**
 * The Leave years that have ended by `today` since `last`, a closed one,
 * did, oldest first, however long each is: those still to close. Where
 * there's no `last`, only the one that ended last. `last` is the last
 * closed unless given, as for a Type that closed others.
 */
export function leaveYearsEnded(
  years: WorkerLeaveYears,
  today: string,
  last: LeaveYearBounds | undefined = years.closed.at(-1),
): WorkerLeaveYear[] {
  const ended = leaveYearBefore(years, leaveYearHolding(years, today).bounds);
  return last
    ? leaveYearsBetween(years, addDays(last.end, 1), ended.bounds.end)
    : [ended];
}

/**
 * The calendar year `param`, a page's `:year`, gives, for `leaveYearsNamed`:
 * the one naming the Leave year today falls in when it's missing, and
 * nothing when it isn't a four-digit year, which the page treats as Not
 * found.
 */
export function yearOf(
  param: string | undefined,
  years: WorkerLeaveYears,
  today: string,
): number | undefined {
  if (param === undefined) return leaveYearHolding(years, today).year;
  return /^[1-9]\d{3}$/.test(param) ? Number(param) : undefined;
}
