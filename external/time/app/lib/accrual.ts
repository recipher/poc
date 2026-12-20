/** Monthly Accrual (ADR 0097). Worked out when read, in days or minutes. */
import { addDays, addMonths, dayNumber } from "./days.ts";
import { leaveYearBounds, type LeaveYearBounds } from "./leave-year.ts";
import type { Counting, LeaveYear, WaitingPeriod } from "./policies.ts";
import type { StandingState } from "./time-off.ts";

/** A share of the Allowance, earned on its date, fractions kept. */
export interface Share {
  on: string;
  amount: number;
}

/** A run of days employed, from and to inclusive, at one pro-rating ratio. */
export interface EmployedPeriod {
  from: string;
  to: string;
  ratio: number;
}

/**
 * The `month`th month of the Leave year `bounds`, from 1: its first and
 * last day and its length in calendar days.
 */
const monthOf = (bounds: LeaveYearBounds, month: number) => {
  const first = addMonths(bounds.start, month - 1);
  const last = addDays(addMonths(bounds.start, month), -1);
  return { first, last, days: dayNumber(last) - dayNumber(first) + 1 };
};

/** The calendar days `period` and `from`–`to` share, times its ratio. */
const weightedDays = (period: EmployedPeriod, from: string, to: string) => {
  const first = period.from > from ? period.from : from;
  const last = period.to < to ? period.to : to;
  return last < first
    ? 0
    : (dayNumber(last) - dayNumber(first) + 1) * period.ratio;
};

/**
 * A twelfth of the Allowance at the end of each month of the Leave year
 * `bounds`, weighted by the calendar days of the month in `periods`, the
 * days employed in order, each at its Working pattern's ratio. Months
 * before the first period earn nothing. The month holding the last
 * period's end, the Leaving date or the year's end, earns on that day
 * whatever makes the year's total exactly `total`, the upfront
 * Entitlement's Allowance part, including any rounding up, less what
 * `paused` takes off (`pausedCutOf`). A paused day counts as a day not
 * employed.
 */
export function monthlyShares(
  bounds: LeaveYearBounds,
  allowance: number,
  total: number,
  periods: readonly EmployedPeriod[],
  paused: readonly PausedRun[] = [],
): Share[] {
  const from = periods[0]?.from;
  const to = periods.at(-1)?.to;
  if (from === undefined || to === undefined) return [];
  const shares: Share[] = [];
  let earned = 0;
  for (let month = 1; month < 12; month++) {
    const { first, last: on, days } = monthOf(bounds, month);
    if (on >= to) break;
    if (on < from) continue;
    const worked = workedDays(periods, first, on, paused);
    const amount = ((allowance / 12) * worked) / days;
    shares.push({ on, amount });
    earned += amount;
  }
  shares.push({ on: to, amount: total - earned });
  return shares;
}

/**
 * Time off that may pause Accrual (ADR 0097): its Type, state, first and
 * last day, `null` while Open, and whether it starts or ends with a half
 * day.
 */
export interface PausingTimeOff {
  typeId: string;
  typeName: string;
  state: StandingState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
}

/** A run of whole calendar days paused, from and to inclusive, by a Type. */
export interface PausedRun {
  from: string;
  to: string;
  typeName: string;
}

/**
 * The whole calendar days each of `pieces` of a Type in `pausedBy` pauses
 * from `from` to `to`, weekends and Holidays included: Standing Time off
 * only, Approved or Recorded, from its first day to its last, Open
 * Absence to `today`. A half day at either end pauses nothing.
 */
export function pausedRunsOf(
  pieces: readonly PausingTimeOff[],
  pausedBy: readonly string[],
  from: string,
  to: string,
  today: string,
): PausedRun[] {
  return pieces.flatMap((piece) => {
    if (piece.state === "requested" || !pausedBy.includes(piece.typeId)) {
      return [];
    }
    const first = piece.startsAfternoon
      ? addDays(piece.firstDay, 1)
      : piece.firstDay;
    const last =
      piece.lastDay === null
        ? today
        : piece.endsMorning
          ? addDays(piece.lastDay, -1)
          : piece.lastDay;
    const runFrom = first > from ? first : from;
    const runTo = last < to ? last : to;
    return runFrom > runTo
      ? []
      : [{ from: runFrom, to: runTo, typeName: piece.typeName }];
  });
}

/** The calendar days `period`, `from`–`to` and each of `runs` share, times its ratio. */
const pausedDays = (
  period: EmployedPeriod,
  from: string,
  to: string,
  runs: readonly PausedRun[],
) =>
  runs.reduce(
    (sum, run) =>
      sum +
      weightedDays(
        period,
        run.from > from ? run.from : from,
        run.to < to ? run.to : to,
      ),
    0,
  );

/** The calendar days of `periods` from `from` to `to`, weighted, less those `runs` pause. */
const workedDays = (
  periods: readonly EmployedPeriod[],
  from: string,
  to: string,
  runs: readonly PausedRun[],
) =>
  periods.reduce(
    (sum, period) =>
      sum + weightedDays(period, from, to) - pausedDays(period, from, to, runs),
    0,
  );

/**
 * What `runs` take off a year's Allowance part: in each month of the
 * Leave year `bounds`, a twelfth of `allowance` times the paused days of
 * `periods` in it, weighted by their ratio, over the month's calendar
 * days. Fractions kept.
 */
export function pausedCutOf(
  bounds: LeaveYearBounds,
  allowance: number,
  periods: readonly EmployedPeriod[],
  runs: readonly PausedRun[],
): number {
  if (runs.length === 0) return 0;
  let cut = 0;
  for (let month = 1; month <= 12; month++) {
    const { first, last, days } = monthOf(bounds, month);
    const paused = periods.reduce(
      (sum, period) => sum + pausedDays(period, first, last, runs),
      0,
    );
    cut += ((allowance / 12) * paused) / days;
  }
  return cut;
}

/**
 * Whether any of `types` on Accrual is paused by another Type: only then
 * is the Worker's Time off read for it.
 */
export const pausesAccrual = (
  types: readonly { settings: { counting: Counting } }[],
) =>
  types.some(
    ({ settings: { counting } }) =>
      counting.per === "leaveYear" &&
      counting.accrual === "monthly" &&
      (counting.pausedBy?.length ?? 0) > 0,
  );

/**
 * The Standing Time off that may pause Accrual from the start of the
 * Leave year `first` to the end of `last`, read with `standingTimeOff`:
 * none, and nothing read, unless one of `policy`'s Types is paused by
 * another ({@link pausesAccrual}).
 */
export const pausingTimeOff = async <Piece>(
  policy: {
    leaveYear: LeaveYear;
    types: Parameters<typeof pausesAccrual>[0];
  },
  first: number,
  last: number,
  standingTimeOff: (from: string, to: string) => Promise<Piece[]>,
): Promise<Piece[]> =>
  pausesAccrual(policy.types)
    ? standingTimeOff(
        leaveYearBounds(policy.leaveYear, first).start,
        leaveYearBounds(policy.leaveYear, last).end,
      )
    : [];

/**
 * The day a Waiting period of `length` `unit`s from `startDate` ends,
 * the first day after it: what was waited for is the Worker's from then,
 * and under the first variant earning starts then (ADR 0097).
 */
export function waitingPeriodEndOf(
  startDate: string,
  { length, unit }: Pick<WaitingPeriod, "length" | "unit">,
) {
  return unit === "months"
    ? addMonths(startDate, length)
    : addDays(startDate, unit === "weeks" ? length * 7 : length);
}
