/** Monthly Accrual (ADR 0097). Worked out when read, in days or minutes. */
import type { Employment, Entitlement } from "./balances.ts";
import { addDays, addMonths, dayNumber } from "./days.ts";
import type { LeaveYearBounds, WorkerLeaveYear } from "./leave-year.ts";
import type { Counting, WaitingPeriod } from "./policies.ts";
import type { StandingState } from "./time-off.ts";

export interface Share {
  on: string;
  amount: number;
}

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

const weightedDays = (period: EmployedPeriod, from: string, to: string) => {
  const first = period.from > from ? period.from : from;
  const last = period.to < to ? period.to : to;
  return last < first
    ? 0
    : (dayNumber(last) - dayNumber(first) + 1) * period.ratio;
};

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

export interface PausedRun {
  from: string;
  to: string;
  typeName: string;
}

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

/** The Waiting period of someone in `employment`, where it reaches into the Leave year `bounds`. */
export function waitingIn(
  waitingPeriod: WaitingPeriod | null | undefined,
  { startDate, leavingDate }: Employment,
  bounds: LeaveYearBounds,
): Entitlement["waitingPeriod"] {
  if (!waitingPeriod) return undefined;
  const yoursFrom = waitingPeriodYoursFrom(startDate, waitingPeriod);
  if (yoursFrom <= bounds.start || startDate > bounds.end) return undefined;
  return {
    yoursFrom,
    variant: waitingPeriod.variant,
    ...(leavingDate != null &&
      leavingDate < yoursFrom && { cutShortBy: leavingDate }),
  };
}
