/**
 * A Worker's Leave years (ADR 0069, ADR 0104, ADR 0106): which one holds a
 * day, which ones a page's `:year` names, and which come before and after.
 * The one place a Leave year is worked out: everything else asks here, and
 * never steps by a calendar year or twelve months to find another. Pure and
 * client-safe; today is always an argument.
 */
import { addDays, addMonths, isoFrom, partsOf } from "./days.ts";
import {
  type LeaveYear,
  type NthLeaveYear,
  nthLeaveYears,
} from "./leave-year-setting.ts";

export interface LeaveYearBounds {
  start: string;
  end: string;
}

/** The whole twelve months a cut-down Leave year was cut from (ADR 0106). */
export interface CutFrom extends LeaveYearBounds {
  /**
   * The last day of the next Leave year, to which what's left of this one may
   * be used: only where that isn't twelve months on, as it's a day more into
   * a leap year from the last day of a month (ADR 0104).
   */
  leftUsableTo?: string;
}

export interface WorkerLeaveYear {
  /**
   * The calendar year it's named by, as `/my-time-off/:year` addresses it.
   * Another may share it, so its `bounds` say which it is, not this.
   */
  year: number;
  bounds: LeaveYearBounds;
  /**
   * The whole twelve months it was cut down from, only where it counts just
   * from the day after the last closed one (ADR 0106): what its share of
   * the Allowance is a share of.
   */
  cutFrom?: CutFrom | undefined;
  /**
   * The whole months after the Start date it started on, only where that's
   * what it goes by, not a fixed day and month (ADR 0104).
   */
  monthsAfterStart?: number;
  /**
   * Whether the day after it is 28 February only because that year has no
   * 29th (ADR 0104): the next Leave year starts then, but one in a leap year
   * a day later, so what lasts for whole years from that day does too.
   */
  shortFebruary?: true;
}

/** What says how long the days a Leave year carries out of it last. */
export type LeaveYearEnding = Pick<
  WorkerLeaveYear,
  "bounds" | "cutFrom" | "shortFebruary"
>;

export interface StoredLeaveYear {
  yearFirstDay: string;
  yearLastDay: string;
  cutFrom?: LeaveYearBounds;
  monthsAfterStart?: number;
}

/**
 * What a Worker's Leave years are worked out from, as `leaveYearsOf` makes
 * it: plain data, so a page can send it to the browser. Read it only
 * through this module.
 */
export interface WorkerLeaveYears {
  leaveYear: LeaveYear;
  startDate: string;
  closed: readonly WorkerLeaveYear[];
}

/**
 * The Leave years of a Worker employed from `startDate`, whose Effective
 * Policy starts them on `leaveYear`, with their `carryOvers` of every Type,
 * each out of a Leave year it closed. The Policy draws them, but a closed
 * one stays as it closed, and the drawn one that overlaps the last of them
 * counts only from the day after it (ADR 0106).
 */
export function leaveYearsOf({
  leaveYear,
  startDate,
  carryOvers,
}: {
  leaveYear: LeaveYear;
  startDate: string;
  carryOvers: readonly StoredLeaveYear[];
}): WorkerLeaveYears {
  const closed = new Map(
    carryOvers.map((stored) => [
      `${stored.yearLastDay} ${stored.yearFirstDay}`,
      leaveYearOf(
        { start: stored.yearFirstDay, end: stored.yearLastDay },
        { ...stored, startDate },
      ),
    ]),
  );
  return {
    leaveYear,
    startDate,
    closed: [...closed.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([, year]) => year),
  };
}

/**
 * The Leave year that counts the days of `bounds`, all or, cut down, some of
 * the twelve months `cutFrom`, of a Worker employed from `startDate`, which
 * started `monthsAfterStart` it, or on a fixed day and month: the one place
 * one is made, named by the year its twelve months start in.
 */
export const leaveYearOf = (
  { start, end }: LeaveYearBounds,
  {
    cutFrom,
    startDate,
    monthsAfterStart,
  }: {
    cutFrom?: LeaveYearBounds | undefined;
    startDate: string;
    monthsAfterStart?: number | undefined;
  },
): WorkerLeaveYear => ({
  year: partsOf((cutFrom ?? { start }).start).year,
  bounds: { start, end },
  ...(cutFrom && {
    cutFrom: cutDownFrom(cutFrom, startDate, monthsAfterStart),
  }),
  ...(monthsAfterStart !== undefined && {
    monthsAfterStart,
    ...(endsInShortFebruary(end, startDate, monthsAfterStart) && {
      shortFebruary: true as const,
    }),
  }),
});

/** Whether a Leave year ending on `end` is one of `shortFebruary`, by the rule that starts the next. */
function endsInShortFebruary(
  end: string,
  startDate: string,
  monthsAfterStart: number,
) {
  const next = addDays(end, 1);
  const { year, month, day } = partsOf(next);
  return (
    month === 2 &&
    day === 28 &&
    partsOf(startDate).day > 28 &&
    wholeLeaveYear(
      { from: "startDate", months: monthsAfterStart },
      startDate,
      year,
    ).start === next
  );
}

/**
 * `years` with the Worker employed from `startDate` instead, the closed ones
 * on the days they are: as they were before it was corrected.
 */
export const leaveYearsWith = (
  years: WorkerLeaveYears,
  startDate: string,
): WorkerLeaveYears => ({
  ...years,
  startDate,
  closed: years.closed.map((year) =>
    leaveYearOf(year.bounds, { ...year, startDate }),
  ),
});

/**
 * The whole twelve months `leaveYear` starts in the calendar year `year` for
 * a Worker employed from `startDate`: to the day before the next. By the
 * Start date, each is worked out from it, never from the year before, and
 * starts on the month's last day where it has no such date (ADR 0104).
 */
export function wholeLeaveYear(
  leaveYear: LeaveYear,
  startDate: string,
  year: number,
): LeaveYearBounds {
  const startIn = (year: number) => {
    if (leaveYear.from !== "startDate") {
      return isoFrom(year, leaveYear.month, leaveYear.day);
    }
    const first = partsOf(addMonths(startDate, leaveYear.months)).year;
    return addMonths(startDate, leaveYear.months + 12 * (year - first));
  };
  return { start: startIn(year), end: addDays(startIn(year + 1), -1) };
}

/** The Leave year the Policy draws from the calendar year `year`. */
const drawnIn = (
  { leaveYear, startDate }: WorkerLeaveYears,
  year: number,
): WorkerLeaveYear =>
  leaveYearOf(wholeLeaveYear(leaveYear, startDate, year), {
    startDate,
    ...(leaveYear.from === "startDate" && {
      monthsAfterStart: leaveYear.months,
    }),
  });

/**
 * The whole twelve months a cut-down Leave year was cut from, of a Worker
 * employed from `startDate`, which started `monthsAfterStart` it, or on a
 * fixed day and month: with how long what's left of it lasts, by what it
 * started on, whatever the Policy says since.
 */
function cutDownFrom(
  { start, end }: LeaveYearBounds,
  startDate: string,
  monthsAfterStart: number | undefined,
): CutFrom {
  const next = addDays(end, 1);
  const lastDay =
    monthsAfterStart === undefined
      ? undefined
      : wholeLeaveYear(
          { from: "startDate", months: monthsAfterStart },
          startDate,
          partsOf(next).year,
        ).end;
  return {
    start,
    end,
    ...(lastDay !== undefined &&
      lastDay !== addDays(addMonths(next, 12), -1) && {
        leftUsableTo: lastDay,
      }),
  };
}

/**
 * The Leave year that holds `day`: the closed one that does, as it closed,
 * or else the one the Policy draws, from the day after the closed one it
 * overlaps, if any, and to the day before the next closed one, between two
 * that don't meet. One before the first closed is drawn whole, and may
 * overlap it (ADR 0106).
 */
export function leaveYearHolding(
  years: WorkerLeaveYears,
  day: string,
): WorkerLeaveYear {
  const closed = years.closed.find(
    ({ bounds }) => bounds.start <= day && bounds.end >= day,
  );
  if (closed) return closed;
  const its = drawnIn(years, partsOf(day).year);
  const drawn = day < its.bounds.start ? drawnIn(years, its.year - 1) : its;
  const before = years.closed.filter(({ bounds }) => bounds.end < day).at(-1);
  if (!before) return drawn;
  const after = years.closed.find(({ bounds }) => bounds.start > day);
  const { start, end } = drawn.bounds;
  const bounds = {
    start: before.bounds.end < start ? start : addDays(before.bounds.end, 1),
    end:
      after && after.bounds.start <= end
        ? addDays(after.bounds.start, -1)
        : end,
  };
  return bounds.start === start && bounds.end === end
    ? drawn
    : leaveYearOf(bounds, {
        cutFrom: drawn.bounds,
        startDate: years.startDate,
        monthsAfterStart: drawn.monthsAfterStart,
      });
}

/** The first and last days of whichever of `years` holds a day. */
export const yearHoldingIn = (years: WorkerLeaveYears) => (day: string) =>
  leaveYearHolding(years, day).bounds;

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
    ...years.closed,
    // The one drawn, wherever closed ones leave it days: from its own first
    // day, or from the day after any of them.
    ...[start, ...years.closed.map(({ bounds }) => addDays(bounds.end, 1))].map(
      (day) => leaveYearHolding(years, day),
    ),
  ]).filter((each) => each.year === year);
}

/**
 * Whether the Leave years `shown` go by the Worker's Start date (ADR 0104):
 * their Policy starts `years` by it, and one shown started on it, as one that
 * closed on a fixed day before the Policy changed didn't.
 */
export const goByStartDate = (
  { leaveYear }: WorkerLeaveYears,
  shown: readonly WorkerLeaveYear[],
) =>
  leaveYear.from === "startDate" &&
  shown.some(({ monthsAfterStart }) => monthsAfterStart !== undefined);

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

/**
 * Whether the Leave year with `bounds` is the Worker's `nth` or a later one:
 * the first is the one that holds their Start date, and one cut down counts as
 * one. Those before the first closed are taken to have started when it did, as
 * the Policy may start them on another day since.
 */
export function reachesLeaveYear(
  years: WorkerLeaveYears,
  { start }: LeaveYearBounds,
  nth: NthLeaveYear,
): boolean {
  const [closed] = years.closed;
  const before: WorkerLeaveYears = closed
    ? { ...years, leaveYear: startOf(closed) }
    : years;
  const holding = (day: string) =>
    leaveYearHolding(closed && day < closed.bounds.start ? before : years, day);
  let { bounds } = holding(years.startDate);
  for (let count = nthLeaveYears.indexOf(nth); count > 0; count--) {
    ({ bounds } = holding(addDays(bounds.end, 1)));
  }
  return start >= bounds.start;
}

/** When a Policy that draws `leaveYear` starts them. */
function startOf({
  bounds,
  cutFrom,
  monthsAfterStart,
}: WorkerLeaveYear): LeaveYear {
  if (monthsAfterStart !== undefined) {
    return { from: "startDate", months: monthsAfterStart };
  }
  const { month, day } = partsOf((cutFrom ?? bounds).start);
  return { month, day };
}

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
  last: LeaveYearBounds | undefined = years.closed.at(-1)?.bounds,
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
