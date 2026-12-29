/** Monthly Accrual (ADR 0097). Worked out when read, in days or minutes. */
import { addDays, addMonths, dayNumber } from "./days.ts";
import type { LeaveYearBounds, WorkerLeaveYear } from "./leave-year.ts";
import type { Counting, WaitingPeriod } from "./policies.ts";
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
 * last day and its length in calendar days. The twelfth runs to the year's
 * last day, which may come a day after twelve months from its first (ADR
 * 0104).
 */
const monthOf = (bounds: LeaveYearBounds, month: number) => {
  const first = addMonths(bounds.start, month - 1);
  const last =
    month === 12 ? bounds.end : addDays(addMonths(bounds.start, month), -1);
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
function monthlyShares(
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
function pausedRunsOf(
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
function pausedCutOf(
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

/** The whole calendar days Time off took out of a year, and what they took off it. */
export interface Paused {
  runs: PausedRun[];
  days: number;
  cut: number;
}

/**
 * A year's monthly Accrual (ADR 0097) for a Worker employed in the Leave
 * year `bounds` from `from` to `to`, in `periods`, whose upfront
 * Allowance part is `total`: what Time off of a Type in `paused.by` takes
 * off it to `today` (`pausedRunsOf`, `pausedCutOf`), counting as days not
 * employed even once the year reads as wholly earned, and, while it's
 * still being earned on `today`, its `shares` (`monthlyShares`), those
 * before `creditedOn` landing as one sum on it, as under a Waiting
 * period's second variant.
 */
export function monthlyAccrualOf({
  bounds,
  allowance,
  total,
  from,
  to,
  periods,
  paused,
  today,
  creditedOn,
}: {
  bounds: LeaveYearBounds;
  allowance: number;
  total: number;
  from: string;
  to: string;
  periods: readonly EmployedPeriod[];
  paused?: { by: readonly string[]; pieces: readonly PausingTimeOff[] };
  /** Not given, the year's end, and every share is still to come. */
  today?: string;
  creditedOn?: string;
}): { paused?: Paused; shares?: Share[] } {
  const runs = paused
    ? pausedRunsOf(paused.pieces, paused.by, from, to, today ?? bounds.end)
    : [];
  const cut =
    runs.length > 0 ? pausedCutOf(bounds, allowance, periods, runs) : 0;
  const shares =
    today === undefined || today <= to
      ? monthlyShares(bounds, allowance, total - cut, periods, runs)
      : undefined;
  return {
    ...(runs.length > 0 && {
      paused: {
        runs,
        days: runs.reduce(
          (sum, run) => sum + dayNumber(run.to) - dayNumber(run.from) + 1,
          0,
        ),
        cut,
      },
    }),
    ...(shares && {
      shares: creditedOn ? creditedAt(creditedOn, shares) : shares,
    }),
  };
}

/**
 * `shares` with those before `on` landing as one sum on `on`, as under a
 * Waiting period's second variant: all of them, on a day after the Leave
 * year, where it ends after the year.
 */
function creditedAt(on: string, shares: readonly Share[]): Share[] {
  const waitedFor = shares.filter((share) => share.on < on);
  if (waitedFor.length === 0) return [...shares];
  const amount = waitedFor.reduce((sum, share) => sum + share.amount, 0);
  return [{ on, amount }, ...shares.filter((share) => share.on >= on)];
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
 * Whether a Worker's Time off may pause Accrual: one of `policy`'s Types is
 * paused by another ({@link pausesAccrual}), or one of their `carryOvers`
 * stored a Paused by list, which its closed year stays cut by.
 */
export const mayPause = (
  policy: { types: Parameters<typeof pausesAccrual>[0] },
  carryOvers: readonly { pausedBy?: readonly string[] }[] = [],
) =>
  pausesAccrual(policy.types) ||
  carryOvers.some(({ pausedBy }) => (pausedBy?.length ?? 0) > 0);

/**
 * The first day after a Waiting period of `length` `unit`s from
 * `startDate`: the same date that many months on (the month's last day
 * where it has none), or that many weeks or days on. It ends the day
 * before; what was waited for is the Worker's from this day, and under
 * the first variant earning starts on it (ADR 0097).
 */
export function waitingPeriodYoursFrom(
  startDate: string,
  { length, unit }: Pick<WaitingPeriod, "length" | "unit">,
) {
  return unit === "months"
    ? addMonths(startDate, length)
    : addDays(startDate, unit === "weeks" ? length * 7 : length);
}

/** The first day a Leave year counts for a Worker, where that's late, and why. */
export interface LateStart {
  day: string;
  /**
   * The Start date itself, the day after a Waiting period in which nothing is
   * earned, or, in a cut-down year, the one after the last that had ended
   * (ADR 0106).
   */
  reason: "startDate" | "waitingPeriod" | "cutDown";
}

/**
 * The first day of the Leave year `bounds` a Type counts a Worker employed
 * from `startDate` as employed, and the reason it isn't the first of the
 * twelve months: the year's own first day where they are by then, late only
 * where it was cut down (`cutFrom`). The one place that says which days come
 * before employment: those of a Waiting period in which nothing is earned do,
 * for the Allowance's share and a Requirement alike, and those of one
 * credited when it ends don't (ADR 0097, ADR 0104).
 */
export function employedFrom(
  startDate: string,
  waitingPeriod: WaitingPeriod | null | undefined,
  { bounds, cutFrom }: Pick<WorkerLeaveYear, "bounds" | "cutFrom">,
): { day: string; reason: LateStart["reason"] | undefined } {
  const waits = waitingPeriod?.variant === "nothingUntilEnd";
  const day = waits
    ? waitingPeriodYoursFrom(startDate, waitingPeriod)
    : startDate;
  return day > bounds.start
    ? { day, reason: waits ? "waitingPeriod" : "startDate" }
    : { day: bounds.start, reason: cutFrom && "cutDown" };
}

/**
 * The first day the Leave year `bounds` counts for an Allowance, and why
 * it's late, as `employedFrom` says; or, where the Policy gives joiners the
 * whole first year (`wholeFirstYear`) and nothing but the Start date in it
 * makes it late, as for someone employed since its first day, with the
 * Start date that so doesn't cut it (`wholeFrom`).
 */
export function countedFrom(
  startDate: string,
  waitingPeriod: WaitingPeriod | null | undefined,
  leaveYear: Pick<WorkerLeaveYear, "bounds" | "cutFrom">,
  wholeFirstYear = false,
): ReturnType<typeof employedFrom> & { wholeFrom?: string } {
  const employed = employedFrom(startDate, waitingPeriod, leaveYear);
  const { start, end } = leaveYear.bounds;
  return wholeFirstYear &&
    employed.reason === "startDate" &&
    employed.day <= end
    ? { ...employedFrom(start, undefined, leaveYear), wholeFrom: startDate }
    : employed;
}
