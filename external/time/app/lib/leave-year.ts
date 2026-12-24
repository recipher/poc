/**
 * A Worker's Leave years (ADR 0069, ADR 0104, ADR 0106): which one holds a
 * day, which ones a page's `:year` names, and which come before and after.
 * The one place a Leave year is worked out: everything else asks here, and
 * never steps by a calendar year or twelve months to find another. Pure and
 * client-safe; today is always an argument.
 */
import { addDays, addMonths, isoFrom, partsOf, shortDayText } from "./days.ts";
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
  /** The days it counts: twelve months, unless it's cut down (`cutFrom`). */
  bounds: LeaveYearBounds;
  /**
   * The whole twelve months it was cut down from, only where it counts just
   * from the day after the last closed one (ADR 0106): what its share of
   * the Allowance is a share of.
   */
  cutFrom?: LeaveYearBounds;
}

/** A closed Leave year: the days it counted, and what it was cut from, if so. */
interface ClosedLeaveYear extends LeaveYearBounds {
  cutFrom?: LeaveYearBounds;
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
  closed: readonly ClosedLeaveYear[];
}

/**
 * The Leave years of a Worker employed from `startDate`, whose Effective
 * Policy starts them on `leaveYear`, with their `carryOvers` of every Type,
 * each out of a Leave year it closed. The Policy draws them, but a closed
 * one stays as it closed, and the drawn one that overlaps the last of them
 * counts only from the day after it (ADR 0106). The Start date changes none
 * today.
 */
export function leaveYearsOf({
  leaveYear,
  startDate,
  carryOvers,
}: {
  leaveYear: LeaveYear;
  startDate: string;
  carryOvers: readonly {
    yearFirstDay: string;
    yearLastDay: string;
    cutFrom?: LeaveYearBounds;
  }[];
}): WorkerLeaveYears {
  const closed = new Map(
    carryOvers.map(({ yearFirstDay: start, yearLastDay: end, cutFrom }) => [
      `${end} ${start}`,
      { start, end, ...(cutFrom && { cutFrom }) },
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

/** The Leave year the Policy draws from the calendar year `year`. */
function drawnIn(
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

/** A closed Leave year, named by the year its twelve months started in. */
const asClosed = ({
  cutFrom,
  start,
  end,
}: ClosedLeaveYear): WorkerLeaveYear => ({
  year: partsOf((cutFrom ?? { start }).start).year,
  bounds: { start, end },
  ...(cutFrom && { cutFrom }),
});

/**
 * The Leave year that holds `day`: the closed one that does, as it closed,
 * or else the one the Policy draws, from the day after the closed one it
 * overlaps, if any. One before the first closed is drawn whole, and may
 * overlap it (ADR 0106).
 */
export function leaveYearHolding(
  years: WorkerLeaveYears,
  day: string,
): WorkerLeaveYear {
  const closed = years.closed.find(
    ({ start, end }) => start <= day && end >= day,
  );
  if (closed) return asClosed(closed);
  const its = drawnIn(years, partsOf(day).year);
  const drawn = day < its.bounds.start ? drawnIn(years, its.year - 1) : its;
  const before = years.closed.filter(({ end }) => end < day).at(-1);
  if (!before || before.end < drawn.bounds.start) return drawn;
  return {
    year: drawn.year,
    bounds: { start: addDays(before.end, 1), end: drawn.bounds.end },
    cutFrom: drawn.bounds,
  };
}

/**
 * The Leave years `year`, a page's `:year`, names, in date order: one, or
 * where their start has moved, more, each with days of its own (ADR 0106).
 */
export function leaveYearsNamed(
  years: WorkerLeaveYears,
  year: number,
): WorkerLeaveYear[] {
  const { start } = drawnIn(years, year).bounds;
  return inDateOrder([
    ...years.closed.map(asClosed),
    // The one drawn, wherever closed ones leave it days: from its own first
    // day, or from the day after any of them.
    ...[start, ...years.closed.map(({ end }) => addDays(end, 1))].map((day) =>
      leaveYearHolding(years, day),
    ),
  ]).filter((each) => each.year === year);
}

/** The Leave year before the one with `bounds`. */
export const leaveYearBefore = (
  years: WorkerLeaveYears,
  { start }: LeaveYearBounds,
) => leaveYearHolding(years, addDays(start, -1));

/** The Leave year after the one with `bounds`. */
export const leaveYearAfter = (
  years: WorkerLeaveYears,
  { end }: LeaveYearBounds,
) => leaveYearHolding(years, addDays(end, 1));

/** Each of `years` once, in date order. */
const inDateOrder = (years: readonly WorkerLeaveYear[]) =>
  [
    ...new Map(
      years.map((each) => [`${each.bounds.start} ${each.bounds.end}`, each]),
    ).values(),
  ].sort((a, b) => (a.bounds.start < b.bounds.start ? -1 : 1));

/** The Leave years that hold any of `days`, each once, in date order. */
export function leaveYearsHolding(
  years: WorkerLeaveYears,
  days: readonly string[],
): WorkerLeaveYear[] {
  return inDateOrder(days.map((day) => leaveYearHolding(years, day)));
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
 * Whether a Worker's Leave years move between `before` and `after`: any
 * from the one open `today` on has other days. It looks four years ahead,
 * as two settings may differ only in a leap year.
 */
export function leaveYearsMove(
  before: WorkerLeaveYears,
  after: WorkerLeaveYears,
  today: string,
): boolean {
  const daysOf = (years: WorkerLeaveYears) =>
    leaveYearsBetween(years, today, addMonths(today, 48))
      .map(({ bounds: { start, end } }) => `${start} ${end}`)
      .join();
  return daysOf(before) !== daysOf(after);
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

/**
 * What's shown in the page's words: "Leave year 1 Jan 2026 – 31 Dec 2026",
 * or where two or more share its `:year` (ADR 0106), each.
 */
export function leaveYearsText(shown: readonly LeaveYearBounds[]) {
  const each = shown.map(
    ({ start, end }) => `${shortDayText(start)} – ${shortDayText(end)}`,
  );
  return each.length === 1
    ? `Leave year ${each[0]!}`
    : `Leave years ${each.slice(0, -1).join(", ")} and ${each.at(-1)!}`;
}
