/**
 * A Worker's Leave years redrawn when their Start date is corrected (ADR
 * 0104): the closed ones worked out from it move, and a year cut down where
 * two settings meet stretches, shrinks or goes to fit (ADR 0106). Pure;
 * today is always an argument.
 */
import { addDays, addMonths, dayNumber, partsOf } from "./days.ts";
import {
  type LeaveYearBounds,
  leaveYearHolding,
  leaveYearOf,
  leaveYearsBetween,
  wholeLeaveYear,
  type WorkerLeaveYear,
  type WorkerLeaveYears,
} from "./leave-year.ts";

/** What a corrected Start date makes of a Worker's Leave years. */
export interface RedrawnYears {
  /** Their Leave years once redrawn. */
  leaveYears: WorkerLeaveYears;
  /**
   * Each closed Leave year as it was, oldest first, and as it's redrawn:
   * the same where it doesn't move, and none where it's no longer a closed
   * one, as it hasn't ended, or has no days left.
   */
  closed: { was: WorkerLeaveYear; is?: WorkerLeaveYear }[];
  /**
   * The Leave years that fill the days a redrawn one left between two
   * closed ones that met, closed too: each with the two it lies between, as
   * they were. It goes by what the later started on.
   */
  filled: {
    is: WorkerLeaveYear;
    before: WorkerLeaveYear;
    after: WorkerLeaveYear;
  }[];
  /**
   * The day an Adjustment on `day` counts from now: the first day of the
   * redrawn Leave year where it was the first of one, or `day` itself, as
   * one on a date of its own stays there.
   */
  adjustmentDay: (day: string) => string;
  /**
   * The day a Yearly addition's first or last Leave year, held by `day`, is
   * held by now: the first day of what the Leave year that held it became, or
   * `day` itself where that didn't move.
   */
  yearlyAdditionDay: (day: string) => string;
}

/** The days `a` and `b` share. */
const daysShared = (a: LeaveYearBounds, b: LeaveYearBounds) =>
  Math.max(
    0,
    dayNumber(a.end < b.end ? a.end : b.end) -
      dayNumber(a.start > b.start ? a.start : b.start) +
      1,
  );

/** The whole twelve months a Leave year counts days of. */
const wholeOf = ({ bounds, cutFrom }: WorkerLeaveYear): LeaveYearBounds =>
  cutFrom ?? bounds;

/**
 * Whether `a` and `b` are the same days, cut from the same twelve months,
 * and what's left of them lasts as long.
 */
export const sameLeaveYear = (a: WorkerLeaveYear, b: WorkerLeaveYear) =>
  a.bounds.start === b.bounds.start &&
  a.bounds.end === b.bounds.end &&
  wholeOf(a).start === wholeOf(b).start &&
  wholeOf(a).end === wholeOf(b).end &&
  a.cutFrom?.leftUsableTo === b.cutFrom?.leftUsableTo;

/**
 * What `years` become, on `today`, once the Worker's Start date is
 * corrected to `startDate`. Those that went by the Start date, closed or
 * not, become the ones it now gives that share most of the closed ones'
 * days, the earlier where two share as many: all that started the same
 * months after it together, so that no two become one. Those closed on a
 * fixed day and month keep their twelve months. Each closed one counts from
 * the day after the closed one before it, where that reaches into it.
 */
export function redrawnYearsOf(
  years: WorkerLeaveYears,
  startDate: string,
  today: string,
): RedrawnYears {
  /** How many calendar years on, or back, those `months` after it become. */
  const shifts = new Map<number, number>();
  const shiftOf = (months: number) => {
    const known = shifts.get(months);
    if (known !== undefined) return known;
    const closed = years.closed.filter(
      ({ monthsAfterStart }) => monthsAfterStart === months,
    );
    const moving =
      closed.length > 0 ? closed : [leaveYearHolding(years, today)];
    const shared = (shift: number) =>
      moving.reduce(
        (total, year) =>
          total + daysShared(year.bounds, drawn(year, months, shift)),
        0,
      );
    const best = [-1, 0, 1].reduce((most, shift) =>
      shared(shift) > shared(most) ? shift : most,
    );
    shifts.set(months, best);
    return best;
  };
  /** The twelve months `months` after the new Start date, `shift` on from `year`. */
  const drawn = (year: WorkerLeaveYear, months: number, shift: number) =>
    wholeLeaveYear(
      { from: "startDate", months },
      startDate,
      partsOf(wholeOf(year).start).year + shift,
    );
  /** The twelve months `year` becomes, or those `back` years before. */
  const redrawnWhole = (year: WorkerLeaveYear, back = 0): LeaveYearBounds => {
    if (year.monthsAfterStart !== undefined) {
      const { monthsAfterStart: months } = year;
      return drawn(year, months, shiftOf(months) - back);
    }
    // A fixed day is never past the 28th, so its months always have it.
    const { start } = wholeOf(year);
    return {
      start: addMonths(start, -12 * back),
      end: addDays(addMonths(start, 12 * (1 - back)), -1),
    };
  };

  const closed: RedrawnYears["closed"] = [];
  const filled: RedrawnYears["filled"] = [];
  // The last day of the closed ones so far, as redrawn.
  let lastEnd: string | undefined;
  /** `whole`, started on what `like` did, from the day after `lastEnd`. */
  const countedFrom = (
    whole: LeaveYearBounds,
    { monthsAfterStart }: WorkerLeaveYear,
  ): WorkerLeaveYear =>
    lastEnd !== undefined && lastEnd >= whole.start
      ? leaveYearOf(
          { start: addDays(lastEnd, 1), end: whole.end },
          { cutFrom: whole, startDate, monthsAfterStart },
        )
      : leaveYearOf(whole, { startDate, monthsAfterStart });
  let openAgain = false;
  for (const [index, was] of years.closed.entries()) {
    const whole = redrawnWhole(was);
    openAgain ||= whole.end >= today;
    if (openAgain || (lastEnd !== undefined && whole.end <= lastEnd)) {
      closed.push({ was });
      continue;
    }
    const before = years.closed[index - 1];
    if (
      lastEnd !== undefined &&
      before &&
      addDays(before.bounds.end, 1) === was.bounds.start
    ) {
      const filling: LeaveYearBounds[] = [];
      for (
        let first = whole.start;
        first > addDays(lastEnd, 1);
        first = filling[0]!.start
      ) {
        filling.unshift(redrawnWhole(was, filling.length + 1));
      }
      for (const each of filling) {
        filled.push({ is: countedFrom(each, was), before, after: was });
        lastEnd = each.end;
      }
    }
    closed.push({ was, is: countedFrom(whole, was) });
    lastEnd = whole.end;
  }

  const leaveYears: WorkerLeaveYears = {
    leaveYear: years.leaveYear,
    startDate,
    closed: [
      ...closed.flatMap(({ is }) => (is ? [is] : [])),
      ...filled.map(({ is }) => is),
    ].sort((a, b) => (a.bounds.end < b.bounds.end ? -1 : 1)),
  };

  const lastClosedWas = years.closed.at(-1)?.bounds;
  const adjustmentDay = (day: string) => {
    const held = leaveYearHolding(years, day);
    if (held.bounds.start !== day) return day;
    const its = closed.find(
      ({ was }) =>
        was.bounds.start === day && was.bounds.end === held.bounds.end,
    );
    if (its?.is) return its.is.bounds.start;
    // Open, or open again: the days left it after the closed ones, or if
    // none are, those it had.
    const whole = redrawnWhole(held);
    const follows =
      its !== undefined || !lastClosedWas || day > lastClosedWas.end;
    const from =
      follows && lastEnd !== undefined && lastEnd >= whole.start
        ? addDays(lastEnd, 1)
        : whole.start;
    const days =
      from <= whole.end ? { start: from, end: whole.end } : held.bounds;
    return leaveYearsBetween(leaveYears, days.start, days.end)
      .map(({ bounds }) => bounds)
      .reduce((most, each) =>
        daysShared(each, days) > daysShared(most, days) ? each : most,
      ).start;
  };

  const yearlyAdditionDay = (day: string) => {
    const { start } = leaveYearHolding(years, day).bounds;
    const startsNow = adjustmentDay(start);
    return startsNow === start ? day : startsNow;
  };

  return { leaveYears, closed, filled, adjustmentDay, yearlyAdditionDay };
}
