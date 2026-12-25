/**
 * Entitlements and Balances (ADR 0069): worked out when read from the
 * Worker's Effective Policy as it stands today, their Start date and their
 * counted days of Standing Time off, for any Leave year. Nothing here is
 * stored but the Carry-overs they add, and a closed Leave year's Allowance
 * its Carry-over holds (ADR 0073). Pure and client-safe; today is always
 * an argument.
 */
import {
  employedFrom,
  monthlyAccrualOf,
  type Paused,
  type PausingTimeOff,
  type Share,
  waitingPeriodYoursFrom,
} from "./accrual.ts";
import {
  amountsTextOf,
  type CarriedUse,
  type CarryOver,
  carryOverIn,
  carriedUseOf,
  forecastOf,
  expiryDateOf,
  forecastsFrom,
  partSourceText,
  type ProtectedAtEnd,
  type CarryOverPart,
  isKeptForGood,
  isTierPart,
  ownDaysLastTo,
  partsTotalOfCarryOver,
  ruleEnding,
  type YearEnd,
  yearEndedOf,
} from "./carry-overs.ts";
import { yearUsesOf } from "./protected-days.ts";
import {
  amountIn,
  type AverageDayOn,
  averageWorkingDays,
} from "./average-working-day.ts";
import {
  addDays,
  dayMonthText,
  dayNumber,
  fullDayText,
  shortDayText,
} from "./days.ts";
import {
  floatingHolidaysCount,
  floatingHolidaysMinutes,
  type FloatingInto,
  type HeldHolidays,
} from "./floating-holidays.ts";
import {
  type CutFrom,
  type LeaveYearBounds,
  leaveYearHolding,
  type WorkerLeaveYear,
  type WorkerLeaveYears,
  yearHoldingIn,
} from "./leave-year.ts";
import {
  carriedYearOf,
  carriedYearText,
  leaveYearDatesText,
} from "./leave-year-names.ts";
import {
  periodsOf,
  proRatedAmount,
  type ProRateBy,
  type ProRatedPeriod,
  ratioOver,
} from "./pro-rating.ts";
import {
  allowanceBySteps,
  type ServiceBehind,
  lastStepTold,
  type ReachedStep,
  serviceBehind,
  type Steps,
} from "./steps.ts";
import { serviceOfText, serviceText } from "./steps-text.ts";
import { standardDayMinutes } from "./working-days.ts";
import { countsAsItsType } from "./time-off.ts";
import type { WorkingPattern } from "./working-patterns.ts";
import {
  byCounting,
  type Accrual,
  capAmount,
  type CarryOverRule,
  withCaps,
  amountText,
  type DayUnit,
  type FullTimeWeek,
  daysText,
  shownDays,
  shownIn,
  hoursText,
  type Type,
  type TypeSettings,
  type WaitingPeriod,
  waitingPeriodIn,
  type WaitingPeriodVariant,
} from "./policies.ts";
import { dayInUnit, fromToAmounts } from "./units.ts";

/**
 * A Worker's first and last days employed: the Start date, and the Leaving
 * date when one is set. Their Entitlements run between them, inclusive.
 */
export interface Employment {
  startDate: string;
  leavingDate?: string | null;
  /**
   * The day their Length of service counts from, where that's before the
   * Start date: only Steps read it (ADR 0105).
   */
  serviceDate?: string | null;
}

/**
 * How an Entitlement was pro-rated: from which day, to which, and how many
 * of the year's days that leaves.
 */
export interface ProRating {
  /** The day it runs from, when the Start date cuts the Leave year's start. */
  from?: string;
  /**
   * Whether `from` is instead the first day a cut-down Leave year counts,
   * the one after the last that had ended (ADR 0106).
   */
  cutDown?: true;
  /** The day it runs to, when the Leaving date cuts the Leave year's end. */
  to?: string;
  /** The calendar days of the Leave year from `from` to `to`, or none. */
  days: number;
  /** The calendar days in the whole Leave year. */
  of: number;
  /**
   * Where Working patterns pro-rate it: each period from `from` to `to`
   * (or the year's bounds), split at each pattern's date, with its ratio,
   * and their ratio together, weighted by days (`ratioOver`). The
   * Allowance × each ratio × its share of the year's days, summed, is
   * rounded up once.
   */
  periods?: ProRatedPeriod[];
  ratio?: number;
}

/**
 * An Adjustment (ADR 0069): signed days in halves, never 0, an
 * Administrator made to a Worker's Entitlement of a Type, with a reason,
 * anchored to the start of the Leave year it was made for. It counts in
 * whichever Leave year contains that day, wherever Leave years start now.
 */
export interface Adjustment {
  id: string;
  typeId: string;
  /** What it was made in, days where absent. */
  unit?: DayUnit;
  /** Its amount in `unit`: signed days, or in hours, minutes. */
  days: number;
  reason: string;
  /** The first day of the Leave year it was made for. */
  leaveYearStart: string;
  /** When it was made, an ISO timestamp. */
  madeAt: string;
  /** The Administrator who made it. */
  madeBy: { name: string };
}

/**
 * `adjustment` in `unit`, converted from the unit it was made in at the
 * average working day on the day it was made.
 */
export function adjustmentIn<T extends Adjustment>(
  adjustment: T,
  unit: DayUnit,
  averageOn: AverageDayOn,
): T {
  const from = adjustment.unit ?? "days";
  if (from === unit) return adjustment;
  const rest = { ...adjustment };
  delete rest.unit;
  return {
    ...rest,
    ...(unit === "hours" ? { unit } : {}),
    days: amountIn(
      adjustment.days,
      from,
      unit,
      averageOn(adjustment.madeAt.slice(0, 10)),
    ),
  } as T;
}

/**
 * An Entitlement: the Allowance a Leave year, and the days it comes to,
 * with how it was pro-rated when the Start date or the Leaving date cuts
 * the year short, and the Adjustments and Carry-overs added to it, when
 * there are any.
 */
export interface Entitlement {
  allowance: number;
  days: number;
  /**
   * The Length of service behind `allowance`, in `days`' unit, and in an
   * open Leave year the next Step (ADR 0105): only where asked for and its
   * Type has Steps, or a closed year's Carry-over stored some.
   */
  service?: ServiceBehind;
  /** How the Allowance is earned, only for a Type on Accrual. */
  shares?: Share[];
  /** When the last share lands on the Leaving date, even at the year’s end. */
  leavingDate?: string;
  /**
   * The whole calendar days Time off of a Type pausing Accrual took out of
   * the year, and what they took off `days`, fractions kept: only on
   * Accrual, where there are any. In a closed year, what rounding up to
   * the half day, or in hours the minute, gave back (`roundedUp`).
   */
  paused?: Paused & { roundedUp?: number };
  /**
   * A Waiting period that reaches into the Leave year (ADR 0097): the day
   * it ends, when what it waited for becomes the Worker's, its variant,
   * and whether a Leaving date before then cuts it short, so that none of
   * the Allowance is.
   */
  waitingPeriod?: {
    /** The first day after it, when what it held back is theirs. */
    yoursFrom: string;
    variant: WaitingPeriodVariant;
    /** The Leaving date that cuts it short, if one does. */
    cutShortBy?: string;
  };
  proRated?: ProRating;
  /**
   * The Floating Holidays added beside the Allowance (ADR 0078), counted
   * exactly, only where the Worker's Holidays float into its Type.
   */
  floatingHolidays?: number;
  adjustments?: Adjustment[];
  /** The Carry-overs into the Leave year, their days below nothing for a deficit. */
  carryOvers?: CarryOver[];
  /**
   * How Standing Time off uses each of `carryOvers`, in its order, where
   * the days were given to work it out.
   */
  uses?: CarriedUse[];
  /**
   * How Standing Time off uses each part of `carryOvers`' Protected days,
   * in their order, where the days were given and there are any.
   */
  partUses?: CarriedUse[][];
  /**
   * The days of `carryOvers` lapsed, their Protected days' included, taken
   * off `days`, where `uses` is.
   */
  lapse?: number;
}

/** Whether `adjustment` counts in the Leave year `bounds`. */
const anchoredIn = (
  { leaveYearStart }: Pick<Adjustment, "leaveYearStart">,
  bounds: LeaveYearBounds,
) => leaveYearStart >= bounds.start && leaveYearStart <= bounds.end;

/** Whether `carryOver` counts in the Leave year `bounds`, by its anchor. */
const carriedInto = ({ anchor }: CarryOver, bounds: LeaveYearBounds) =>
  anchor >= bounds.start && anchor <= bounds.end;

/** The Carry-over of the Leave year `bounds` itself, made when it ended. */
const closing = (carryOvers: readonly CarryOver[], bounds: LeaveYearBounds) =>
  carryOvers.find(
    ({ yearFirstDay, yearLastDay }) =>
      yearFirstDay === bounds.start && yearLastDay === bounds.end,
  );

/** The days `adjustments` add up to. */
const sumOf = (adjustments: readonly Pick<Adjustment, "days">[]) =>
  adjustments.reduce((total, { days }) => total + days, 0);

/** The Protected days `carryOvers` hold, in all. */
const carriedProtectedOf = (carryOvers: readonly CarryOver[]) =>
  carryOvers.reduce(
    (total, carryOver) => total + partsTotalOfCarryOver(carryOver),
    0,
  );

/**
 * The Entitlement an `allowance` a Leave year, or the one its `steps` give
 * by Length of service (`allowanceBySteps`), comes to in the Leave year
 * `bounds`, for a Worker employed from their Start date to their Leaving
 * date, if any (`employment`), with their `adjustments` of the Type: the
 * whole Allowance when they're employed the whole year, otherwise
 * pro-rated by the calendar days from the Start date (or the year's start)
 * to the Leaving date (or the year's end), inclusive, rounded up to the
 * nearest half day, and none for a year wholly outside the two; plus each
 * Adjustment and each of their `carryOvers` of the Type anchored in the
 * year. A closed Leave year with a Carry-over out of it reads that
 * Carry-over's Allowance and Waiting period, none where it stores none,
 * instead of `allowance` and `waitingPeriod` (ADR 0073, ADR 0098), and its
 * Floating Holidays, if any, instead of counting them (ADR 0078). It stays
 * cut by the days its Carry-over's Paused by list paused, not `paused.by`'s,
 * rounded up to the half day, or in hours the minute, as a year that
 * `closes` is when its Carry-over is first fixed (ADR 0097). Given the
 * Worker's Standing `days` of the Type and `today` (`use`), each
 * Carry-over's Lapse is taken off once it has expired; without them the
 * whole Carry-over counts. Given what the Holidays that float into the
 * Type are counted from (`held`), their count in the year is added beside the Allowance,
 * exactly, not pro rata (ADR 0078).
 *
 * A year cut down from the twelve months `cutFrom` counts only the days in
 * `bounds`, the first of them as a Start date partway through those months
 * is (ADR 0106): its share, its Accrual, its Floating Holidays and its
 * Steps go by it, but a Waiting period, and Length of service, still by the
 * Worker's own Start date. A closed one's is its Carry-over's.
 */
export function entitlementOf({
  allowance,
  steps,
  accrual,
  paused,
  closes = false,
  waitingPeriod,
  bounds,
  cutFrom,
  employment,
  adjustments = [],
  carryOvers = [],
  use,
  held,
  unit = "days",
  standardDay = standardDayMinutes,
  proRateBy,
  averageOn = averageWorkingDays([], standardDay),
  yearHolding,
}: {
  /** The Type's own Allowance: what it gives before any Step. */
  allowance: number;
  steps?: Steps | undefined;
  accrual?: Accrual | null;
  /**
   * The Types that pause it on Accrual, and the Worker's Time off that
   * might: what of it is Standing and of one of the Types pauses it.
   */
  paused?: { by: readonly string[]; pieces: readonly PausingTimeOff[] };
  /**
   * Whether it's worked out to fix the year's Carry-over, as the year
   * closes: its paused cut rounded as a closed year's is.
   */
  closes?: boolean;
  /** The Type's Waiting period from the Start date, if it has one. */
  waitingPeriod?: WaitingPeriod | null;
  bounds: LeaveYearBounds;
  /** The twelve months a cut-down Leave year was cut from. */
  cutFrom?: CutFrom | undefined;
  employment: Employment;
  adjustments?: readonly Adjustment[];
  carryOvers?: readonly CarryOver[];
  use?: { days: readonly StandingDay[]; today: string };
  /** What they're counted from, where their Holidays float into the Type. */
  held?: HeldHolidays;
  /**
   * What the Allowance and days are in: in hours, minutes, pro-rating
   * rounding up to a whole minute, and each Floating Holiday its length on
   * the day, `standardDay` long without a Working pattern.
   */
  unit?: DayUnit;
  standardDay?: number;
  /**
   * The Working patterns and Full-time week it's pro-rated by, where its
   * Type pro-rates: none, a ratio of 1 throughout.
   */
  proRateBy?: ProRateBy;
  /**
   * The Worker's average working day on each date, which Adjustments and
   * Carry-overs in the other unit are converted at: the Standard day
   * where not given.
   */
  averageOn?: AverageDayOn;
  /**
   * The Worker's Leave year holding a day, to say the Length of service
   * behind the Allowance (`service`) and the next Step's Leave year.
   */
  yearHolding?: (day: string) => LeaveYearBounds;
}): Entitlement {
  const made = adjustments
    .filter((adjustment) => anchoredIn(adjustment, bounds))
    .map((adjustment) => adjustmentIn(adjustment, unit, averageOn));
  const inUnit = carryOvers.map((carryOver) =>
    carryOverIn(carryOver, unit, averageOn),
  );
  const carried = inUnit.filter((carryOver) => carriedInto(carryOver, bounds));
  const closed = closing(inUnit, bounds);
  // The whole Leave year its Allowance is for.
  const cut = closed ? closed.cutFrom : cutFrom;
  const whole = cut ?? bounds;
  const waitedBy = closed ? closed.waitingPeriod : waitingPeriod;
  const waiting = waitingIn(waitedBy, employment, bounds);
  // The year's one Allowance, which pro-rating and Accrual take (ADR 0105).
  const yearAllowance =
    closed?.allowance ??
    allowanceBySteps({ allowance, steps, bounds, employment }).allowance;
  const allowed = proRatedOf(
    yearAllowance,
    { bounds, whole },
    // By the days employed, a Waiting period that earns nothing left out.
    waiting
      ? {
          ...employment,
          startDate: employedFrom(employment.startDate, waitedBy).day,
        }
      : employment,
    unit,
    proRateBy,
  );
  if (yearHolding) {
    // A closed year by the Steps its Carry-over stored, with no next: that's
    // for the year after, by whatever its own Policy says.
    const stepped = closed
      ? closed.steps && { allowance: yearAllowance, steps: closed.steps }
      : steps && { allowance, steps, yearHolding };
    if (stepped) {
      allowed.service = serviceBehind({ ...stepped, bounds, employment });
    }
  }
  if (waiting) allowed.waitingPeriod = waiting;
  if (waiting?.cutShortBy) allowed.days = 0;
  const earning =
    !closed &&
    !waiting?.cutShortBy &&
    (!use || use.today <= (allowed.proRated?.to ?? bounds.end));
  // A closed year by the list its Carry-over stored, never today's Policy.
  const pausedBy = closed ? (closed.pausedBy ?? []) : (paused?.by ?? []);
  const accrues = closed ? pausedBy.length > 0 : accrual === "monthly";
  if (accrues && !waiting?.cutShortBy) {
    const from = allowed.proRated?.from ?? bounds.start;
    const to = allowed.proRated?.to ?? bounds.end;
    const periods =
      allowed.proRated?.periods ?? (from <= to ? [{ from, to, ratio: 1 }] : []);
    // A paused day counts as a day not employed, cutting the year down
    // even once it reads as wholly earned, or closed (ADR 0097).
    const monthly = monthlyAccrualOf({
      bounds: whole,
      allowance: yearAllowance,
      total: allowed.days,
      from,
      to,
      periods,
      ...(paused && { paused: { by: pausedBy, pieces: paused.pieces } }),
      // A closed year's shares have all come.
      today: closed ? addDays(to, 1) : use?.today,
      creditedOn:
        waiting?.variant === "creditedAtEnd" ? waiting.yoursFrom : undefined,
    });
    if (monthly.paused) {
      const earned = allowed.days - monthly.paused.cut;
      if (closed || closes) {
        // Rounded up as pro-rating rounds, a hair under a part taken as it.
        const parts = unit === "hours" ? 1 : 2;
        const rounded = Math.max(0, Math.ceil(earned * parts - 1e-9) / parts);
        allowed.days = rounded;
        allowed.paused = { ...monthly.paused, roundedUp: rounded - earned };
      } else {
        allowed.days = earned;
        allowed.paused = monthly.paused;
      }
    }
    if (monthly.shares) {
      allowed.shares = monthly.shares;
      if (employment.leavingDate && employment.leavingDate <= bounds.end) {
        allowed.leavingDate = employment.leavingDate;
      }
    }
  } else if (waiting && earning && (!use || use.today < waiting.yoursFrom)) {
    // Upfront, the whole of it lands the day after the Waiting period.
    allowed.shares = [{ on: waiting.yoursFrom, amount: allowed.days }];
  }
  // Counted, in hours each its length on the day; a closed year's as its
  // Carry-over stored their count, in hours at the average working day
  // on its last day.
  const floatingHolidays = closed
    ? closed.floatingHolidays === undefined || unit === "days"
      ? closed.floatingHolidays
      : amountIn(
          closed.floatingHolidays,
          "days",
          "hours",
          averageOn(bounds.end),
        )
    : held &&
      (unit === "hours"
        ? floatingHolidaysMinutes(held, bounds, employment, standardDay)
        : floatingHolidaysCount(held, bounds, employment));
  const proRated: Entitlement =
    floatingHolidays === undefined
      ? allowed
      : {
          ...allowed,
          days: allowed.days + floatingHolidays,
          floatingHolidays,
        };
  if (made.length === 0 && carried.length === 0) return proRated;
  const inYear = use?.days.filter(
    ({ date }) => date >= bounds.start && date <= bounds.end,
  );
  const yearUses =
    use && inYear && carried.length > 0
      ? yearUsesOf({
          carryOvers: carried,
          own:
            proRated.days +
            sumOf(made) +
            sumOf(carried.filter(({ days }) => days < 0)),
          days: inYear,
          bounds,
          cutFrom: cut,
          today: use.today,
        })
      : undefined;
  const uses = yearUses?.uses;
  const partUses = yearUses?.partUses;
  const lapse =
    yearUses === undefined
      ? 0
      : [...yearUses.uses, ...yearUses.partUses.flat()].reduce(
          (total, { lapse }) => total + lapse,
          0,
        );
  const hasParts = carried.some(({ parts = [] }) => parts.length > 0);
  return {
    ...proRated,
    days:
      proRated.days +
      sumOf(made) +
      sumOf(carried) +
      carriedProtectedOf(carried) -
      lapse,
    ...(made.length > 0 ? { adjustments: made } : {}),
    ...(carried.length > 0 ? { carryOvers: carried } : {}),
    ...(uses ? { uses, lapse } : {}),
    ...(partUses && hasParts ? { partUses } : {}),
  };
}

/**
 * The Waiting period `waitingPeriod` from the Start date, where it ends
 * after the Leave year `bounds` starts and the Worker is employed in it:
 * cut short where the Leaving date comes before it ends.
 */
function waitingIn(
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

/**
 * An Allowance pro-rated to the days employed of the Leave year `bounds`,
 * as `entitlementOf` says, a share of the `whole` it was cut from, in
 * `unit`, and by Working pattern where `proRateBy` is given and a pattern
 * is in force in them: the Allowance × each period's ratio × its share of
 * the year's days, summed, rounded up once to a half day, or in hours to a
 * minute.
 */
function proRatedOf(
  allowance: number,
  { bounds, whole }: { bounds: LeaveYearBounds; whole: LeaveYearBounds },
  { startDate, leavingDate }: Employment,
  unit: DayUnit,
  proRateBy?: ProRateBy,
): Entitlement {
  const cutDown = bounds.start > whole.start && startDate <= bounds.start;
  const from = cutDown
    ? bounds.start
    : startDate > bounds.start
      ? startDate
      : undefined;
  const to =
    leavingDate != null && leavingDate < bounds.end ? leavingDate : undefined;
  const periods = proRateBy
    ? periodsOf(from ?? bounds.start, to ?? bounds.end, proRateBy, unit)
    : [];
  const patterned = periods.some(({ patternId }) => patternId !== null);
  if (from === undefined && to === undefined && !patterned) {
    return { allowance, days: allowance };
  }
  const of = dayNumber(whole.end) - dayNumber(whole.start) + 1;
  const days = Math.max(
    0,
    dayNumber(to ?? bounds.end) - dayNumber(from ?? bounds.start) + 1,
  );
  const worked = patterned
    ? periods.reduce((total, period) => total + period.days * period.ratio, 0)
    : days;
  // Rounded up in half days (or minutes), whole numbers, so nothing else
  // is rounded. A hair under a whole part is taken as it, so a ratio's
  // float error never adds one.
  const parts = unit === "hours" ? 1 : 2;
  const rounded = Math.max(
    0,
    Math.ceil((allowance * parts * worked) / of - 1e-9),
  );
  return {
    allowance,
    days: rounded / parts,
    proRated: {
      ...(from !== undefined ? { from } : {}),
      ...(cutDown ? { cutDown } : {}),
      ...(to !== undefined ? { to } : {}),
      days,
      of,
      ...(patterned ? { periods, ratio: ratioOver(periods) } : {}),
    },
  };
}

/** One counted day of Standing Time off, as `time_off_days` holds it. */
export interface StandingDay {
  typeId: string;
  state: "requested" | "approved" | "recorded";
  date: string;
  /** 0.5 or 1. */
  amount: number;
  /** Its minutes, its length or half of it, which a Balance in hours sums. */
  minutes: number;
}

/**
 * What's left of one Type's Entitlement in one Leave year: the days taken
 * (gone, of Approved or Recorded Time off), booked (still to come of
 * them) and awaiting a decision (Requested), and what's left once they're
 * all taken, below nothing when overdrawn.
 */
export interface Balance {
  type: Pick<Type, "id" | "name" | "family">;
  /**
   * What its figures are in: days, or in hours, minutes, the counted
   * days' minutes summed.
   */
  unit: DayUnit;
  /** The calendar year the Leave year starts in. */
  year: number;
  bounds: LeaveYearBounds;
  /** The twelve months its Leave year was cut down from, if it was (ADR 0106). */
  cutFrom?: CutFrom;
  entitlement: Entitlement;
  /**
   * Standing Time off in this Leave year, in this Balance’s unit, for
   * requests under Accrual or a Waiting period, even one that has ended.
   */
  standing?: { date: string; amount: number }[];
  taken: number;
  booked: number;
  awaiting: number;
  left: number;
  /**
   * What the year's end does to it, only when something is left or over:
   * once the year has ended, what its Carry-over carried and lapsed; in
   * the year's last three months, a forecast as the Policy stands today.
   */
  yearEnd?: YearEnd;
  /**
   * The Step behind its Allowance (`entitlement.service`), while today is
   * before the day it's reached, and it's the next one.
   */
  stepToCome?: ReachedStep;
  /**
   * In a later Leave year, what of its `entitlement.service` rests on a Step
   * after the next as of today: only the `next` it gives, or its `allowance`
   * too. Only the next is ever told, as a Policy may change the rest.
   */
  beyondNextStep?: "next" | "allowance";
  /**
   * What's to come and when, where the Leave year gives nothing: only given
   * all their Leave years (`noneYetOf`).
   */
  noneYet?: NoneYet;
}

/**
 * What a Leave year that gives nothing yet is waiting for: nothing of its
 * Type until `from`, then `days` of it, as pages and Tools say it.
 */
export interface NoneYet {
  /** The first day any of it is theirs, in a later Leave year. */
  from: string;
  /** What that Leave year's Entitlement is, in the Type's unit. */
  days: number;
  /** Whether it's earned month by month from then, not all theirs at once. */
  earnedMonthly?: true;
  /**
   * Whether `days` rests on a Step after the next as of today, so is never
   * told (`Balance.beyondNextStep`).
   */
  beyondNextStep?: true;
}

/**
 * What the Worker is waiting for in the Leave year `bounds`, not over on
 * `today`, where its `entitlement` is nothing because a Waiting period runs
 * past its end, as Japan's first part year (ADR 0104), or they start after
 * it: the one place that says so. Nothing where the year gives anything, an
 * Adjustment included, or they leave before any is theirs. `entitlementIn`
 * gives their Entitlement of the Type, counted by `counting`, in another of
 * their `leaveYears`, with its `service`.
 */
export function noneYetOf({
  entitlement,
  bounds,
  leaveYears,
  entitlementIn,
  counting: { accrual, allowance, steps },
  employment,
  today,
}: {
  entitlement: Entitlement;
  bounds: LeaveYearBounds;
  leaveYears: WorkerLeaveYears;
  entitlementIn: (leaveYear: WorkerLeaveYear) => Entitlement;
  counting: {
    allowance: number;
    steps?: Steps | undefined;
    accrual?: Accrual | null | undefined;
  };
  employment: Employment;
  today: string;
}): NoneYet | undefined {
  if (entitlement.days !== 0 || today > bounds.end) return;
  const { startDate } = employment;
  const toStart = startDate > bounds.end;
  const { waitingPeriod } = toStart
    ? entitlementIn(leaveYearHolding(leaveYears, startDate))
    : entitlement;
  if (waitingPeriod?.cutShortBy) return;
  const from = waitingPeriod?.yoursFrom ?? (toStart ? startDate : undefined);
  if (from === undefined || from <= bounds.end) return;
  const { days, service } = entitlementIn(leaveYearHolding(leaveYears, from));
  if (days <= 0) return;
  const told =
    service?.step && steps
      ? lastStepTold({
          allowance,
          steps,
          employment,
          yearHolding: yearHoldingIn(leaveYears),
          today,
        })
      : Infinity;
  return {
    from,
    days,
    ...(accrual === "monthly" && { earnedMonthly: true }),
    ...((service?.step?.months ?? 0) > told && { beyondNextStep: true }),
  };
}

/** What's to come after "None yet": "10 days from 1 Apr 2027". */
export const noneYetText = (
  { from, days, earnedMonthly, beyondNextStep }: NoneYet,
  unit: DayUnit = "days",
) =>
  beyondNextStep
    ? `from ${shortDayText(from)}`
    : `${amountText(days, unit)} from ${shortDayText(from)}${earnedMonthly ? ", earned monthly" : ""}`;

/**
 * What the Time off form and `request_leave`'s card say of days asked for in
 * a Leave year that gives nothing yet: "No Annual leave until 1 Apr 2027,
 * when 10 days are yours", or theirs `forApprover`.
 */
function noneUntilText(
  typeName: string,
  { from, days, earnedMonthly, beyondNextStep }: NoneYet,
  unit: DayUnit,
  forApprover: boolean,
) {
  const amount = amountText(days, unit);
  const are = days === 1 && unit === "days" ? "is" : "are";
  const when = beyondNextStep
    ? ""
    : earnedMonthly
      ? `, when ${amount} start to be earned month by month`
      : `, when ${amount} ${are} ${forApprover ? "theirs" : "yours"}`;
  return `No ${typeName} until ${shortDayText(from)}${when}.`;
}

/**
 * What Team's list says of a Worker by the first `balance` on their cards,
 * of the Leave year today falls in: "Annual leave: 5 days left to 14 Jul
 * 2027", or "Annual leave: None yet, 10 days from 1 Apr 2027".
 */
export function balanceLineText({
  type,
  unit,
  bounds,
  left,
  noneYet,
}: Balance) {
  return `${type.name}: ${
    noneYet && left === 0
      ? `None yet, ${noneYetText(noneYet, unit)}`
      : `${leftText(left, unit)} to ${shortDayText(bounds.end)}`
  }`;
}

/** What's earned by `day`, including a share landing that day. */
export function earnedBy({ entitlement, bounds }: Balance, day: string) {
  // Nothing, carried days included, is the Worker's in a Waiting period.
  const { waitingPeriod } = entitlement;
  if (waitingPeriod && day < waitingPeriod.yoursFrom) return 0;
  if (!entitlement.shares) return entitlement.days;
  if (day < bounds.start) return 0;
  let allowance = 0;
  let earned = 0;
  for (const share of entitlement.shares) {
    allowance += share.amount;
    if (share.on <= day) earned += share.amount;
  }
  // Everything beside the Allowance is the Worker's in full.
  return entitlement.days - allowance + earned;
}

/**
 * A Worker's Balances in `leaveYear`, one of their Leave years, one per
 * Type of their Effective Policy (its `types`) that counts
 * against an Entitlement, in its order: each Entitlement from the Start
 * date `startDate` to the Leaving date `leavingDate`, if any, less the Standing `days` falling in that Leave year,
 * a day gone once it's before `today`. Each says what the year's end does
 * to it (`yearEnd`), where something is left or over: what its stored
 * Carry-over fixed once it has ended, or, in its last three months,
 * what would carry over and lapse by the rule of `types` today, for a
 * Worker still employed the day after it ends, Protected days included:
 * those the year's Standing `days` and `protectingDays` of the rule's
 * protecting Types would newly protect too.
 */
export function balancesOf({
  leaveYear,
  leaveYears,
  types,
  startDate,
  leavingDate = null,
  serviceDate = null,
  days,
  protectingDays = [],
  pausing = [],
  closes = false,
  today,
  adjustments = [],
  carryOvers = [],
  floatingInto,
  standardDay = standardDayMinutes,
  patterns = [],
  fullTimeWeek,
}: {
  leaveYear: WorkerLeaveYear;
  /**
   * All their Leave years, for a card to say the Length of service behind an
   * Allowance by Steps and the next one (`Entitlement.service`).
   */
  leaveYears?: WorkerLeaveYears;
  types: readonly {
    type: Pick<Type, "id" | "name" | "family">;
    settings: TypeSettings;
  }[];
  startDate: string;
  /** Their last day employed, if one is set. */
  leavingDate?: string | null;
  /** The day their Length of service counts from, if before the Start date. */
  serviceDate?: string | null;
  days: readonly StandingDay[];
  /**
   * The Working days of their Standing leave for an Arrival or an
   * Occasion, which never use a Balance but may protect one (ADR 0085).
   */
  protectingDays?: readonly StandingDay[];
  /**
   * Their Time off that may pause a Type on Accrual, of any Type, Leave
   * for an Arrival included: what of it is Standing and of a Type its
   * Policy pauses it by takes those days out of its year (ADR 0097).
   */
  pausing?: readonly PausingTimeOff[];
  /**
   * Whether they're worked out to fix the year's Carry-overs, as it
   * closes: each paused cut rounded as a closed year's is.
   */
  closes?: boolean;
  today: string;
  /** The Worker's Adjustments, of any Type and Leave year. */
  adjustments?: readonly Adjustment[];
  /** The Worker's Carry-overs, of any Type and Leave year. */
  carryOvers?: readonly CarryOver[];
  /** Their Holidays, where they float into a Type (`floatingOf`). */
  floatingInto?: FloatingInto;
  /**
   * Their Standard day, in minutes: how long a Floating Holiday is, in a
   * Type counted in hours.
   */
  standardDay?: number;
  /**
   * Their Working patterns, which with `standardDay` give the average
   * working day that Adjustments and Carry-overs in the other unit are
   * converted at, and, with their
   * `fullTimeWeek` (`proRateByOf`), pro-rate each Type that counts per
   * Leave year and doesn't say not. Without a Full-time week, nothing is
   * pro-rated by pattern.
   */
  patterns?: readonly WorkingPattern[];
  fullTimeWeek?: FullTimeWeek;
}): Balance[] {
  const { year, bounds, cutFrom } = leaveYear;
  const averageOn = averageWorkingDays(patterns, standardDay);
  const proRateBy: ProRateBy | undefined = fullTimeWeek && {
    patterns,
    fullTimeWeek,
  };
  return types.flatMap(({ type, settings }) => {
    const counting = byCounting(settings.counting, {
      none: () => undefined,
      leaveYear: (perYear) => perYear,
      rolling: () => undefined,
      occasion: () => undefined,
      arrival: () => undefined,
    });
    if (!counting) return [];
    const unit = counting.unit ?? "days";
    // Each day as its unit counts it.
    const counted = dayInUnit(unit);
    const own = days.filter(({ typeId }) => typeId === type.id).map(counted);
    const carried = carryOvers
      .filter(({ typeId }) => typeId === type.id)
      .map((carryOver) => carryOverIn(carryOver, unit, averageOn));
    const entitlementIn = ({ bounds, cutFrom }: WorkerLeaveYear) =>
      entitlementOf({
        allowance: counting.allowance,
        steps: counting.steps,
        accrual: counting.accrual ?? null,
        // Given whatever the Policy says, as a closed year reads its
        // Carry-over's list.
        ...(pausing.length > 0 && {
          paused: { by: counting.pausedBy ?? [], pieces: pausing },
        }),
        closes,
        waitingPeriod: waitingPeriodIn(counting.waitingPeriod),
        bounds,
        cutFrom,
        employment: { startDate, leavingDate, serviceDate },
        adjustments: adjustments.filter(({ typeId }) => typeId === type.id),
        carryOvers: carried,
        use: { days: own, today },
        held: floatingInto?.typeId === type.id ? floatingInto.held : undefined,
        unit,
        standardDay,
        averageOn,
        ...(leaveYears && {
          yearHolding: yearHoldingIn(leaveYears),
        }),
        ...(proRateBy && counting.proRate !== false ? { proRateBy } : {}),
      });
    const entitlement = entitlementIn(leaveYear);
    const employment = { startDate, leavingDate, serviceDate };
    const noneYet =
      leaveYears &&
      noneYetOf({
        entitlement,
        bounds,
        leaveYears,
        entitlementIn,
        counting,
        employment,
        today,
      });
    const { service } = entitlement;
    const { steps } = counting;
    const told =
      service && steps && leaveYears && (bounds.start > today || noneYet)
        ? lastStepTold({
            allowance: counting.allowance,
            steps,
            employment,
            yearHolding: yearHoldingIn(leaveYears),
            today,
          })
        : Infinity;
    const beyondNextStep =
      (service?.step?.months ?? 0) > told
        ? ("allowance" as const)
        : (service?.next?.months ?? 0) > told
          ? ("next" as const)
          : undefined;
    const stepToCome =
      service?.step &&
      service.step.reachedOn > today &&
      beyondNextStep !== "allowance"
        ? service.step
        : undefined;
    let taken = 0;
    let booked = 0;
    let awaiting = 0;
    for (const day of own) {
      if (day.date < bounds.start || day.date > bounds.end) continue;
      if (day.state === "requested") awaiting += day.amount;
      else if (day.date < today) taken += day.amount;
      else booked += day.amount;
    }
    const left = entitlement.days - taken - booked - awaiting;
    const rule = ruleEnding(counting.carryOver, cutFrom);
    const ended = closing(carried, bounds);
    // An upfront Type's Waiting period that has ended still holds the
    // Time off within it to what was earned, in an open year it's employed
    // in (ADR 0097).
    const waited =
      entitlement.waitingPeriod !== undefined &&
      !entitlement.waitingPeriod.cutShortBy &&
      !ended &&
      today <= (entitlement.proRated?.to ?? bounds.end);
    const yearEnd = ended
      ? yearEndedOf(ended)
      : today >= forecastsFrom(bounds) &&
          today <= bounds.end &&
          (leavingDate === null || leavingDate > bounds.end)
        ? forecastOf(
            left,
            proRatedRule(rule, entitlement, unit),
            { bounds, cutFrom },
            protectedAtEndOf(
              entitlement,
              { bounds, cutFrom },
              coveredOf(
                rule,
                bounds,
                [...days, ...protectingDays].map(counted),
              ),
            ),
          )
        : undefined;
    return [
      {
        type: { id: type.id, name: type.name, family: type.family },
        unit,
        year,
        bounds,
        ...(cutFrom && { cutFrom }),
        entitlement,
        ...((entitlement.shares || waited) && {
          standing: own
            .filter(({ date }) => date >= bounds.start && date <= bounds.end)
            .map(({ date, amount }) => ({ date, amount })),
        }),
        taken,
        booked,
        awaiting,
        left,
        ...(yearEnd && yearEnd.left !== 0 ? { yearEnd } : {}),
        ...(stepToCome && { stepToCome }),
        ...(beyondNextStep && { beyondNextStep }),
        ...(noneYet && { noneYet }),
      },
    ];
  });
}

/**
 * `rule` with each Tier's cap pro-rated as `entitlement`'s Allowance was, rounded
 * up to a half day or a minute: by its whole pro-rating figure, the share
 * of the year employed with each period weighted by its Working pattern
 * ratio (ADR 0088); or, for a Carry-over made before that (`partYear`
 * false), by the pattern ratio alone (ADR 0069). As it is where neither
 * cuts it. Its Protected days are never pro-rated.
 */
export function proRatedRule(
  rule: CarryOverRule,
  { proRated }: Pick<Entitlement, "proRated">,
  unit: DayUnit = "days",
  partYear = true,
): CarryOverRule {
  if (proRated === undefined) return rule;
  const ratio = proRated.ratio ?? 1;
  const figure = partYear ? (proRated.days * ratio) / proRated.of : ratio;
  if (figure === 1) return rule;
  return {
    ...rule,
    tiers: withCaps(rule.tiers, ({ cap }) =>
      typeof cap === "number" ? proRatedAmount(cap, figure, unit) : cap,
    ),
  };
}

/**
 * The Working days that `rule`'s protecting Types covered in the Leave
 * year `bounds`, of the Standing `days` given, what its end would newly
 * protect at most (ADR 0085).
 */
export function coveredOf(
  rule: CarryOverRule,
  bounds: LeaveYearBounds,
  days: readonly StandingDay[],
) {
  const protectors = new Set(rule.protectedBy.map(({ typeId }) => typeId));
  let covered = 0;
  for (const day of days) {
    if (!protectors.has(day.typeId)) continue;
    if (day.date < bounds.start || day.date > bounds.end) continue;
    covered += day.amount;
  }
  return covered;
}

/**
 * What the Protected days of an Entitlement in the Leave year `bounds`
 * come to at its end, as Standing Time off uses them: the unused days of
 * parts that lapse by then and haven't yet, and of those that outlast it,
 * with the Working days its protecting Types `covered` in it, and the
 * unused days carried by the ordinary rule that outlast it, those kept for
 * good among them only out of a cut-down year (`cutFrom`), as `passingOf`
 * has it. A cut-down year's Tiers cap nothing, so those carried by the
 * ordinary rule that lapse by its end are counted among what does. None
 * without any.
 */
export function protectedAtEndOf(
  { carryOvers = [], uses, partUses }: Entitlement,
  { bounds, cutFrom }: Pick<WorkerLeaveYear, "bounds" | "cutFrom">,
  covered = 0,
): ProtectedAtEnd | undefined {
  // Days carried by the ordinary rule that outlast the year pass through
  // (ADR 0088).
  const carried = carryOvers.reduce((total, carryOver, index) => {
    const use = uses?.[index];
    return carryOver.days > 0 &&
      use &&
      !use.expired &&
      (use.expiryDate === null
        ? cutFrom !== undefined
        : use.expiryDate > bounds.end)
      ? total + use.unused
      : total;
  }, 0);
  const lapsing = !cutFrom
    ? 0
    : carryOvers.reduce((total, { days }, index) => {
        const use = uses?.[index];
        return days > 0 &&
          use &&
          !use.expired &&
          use.expiryDate !== null &&
          use.expiryDate <= bounds.end
          ? total + use.unused
          : total;
      }, 0);
  if (!partUses && covered === 0 && carried === 0 && lapsing === 0) {
    return undefined;
  }
  const atEnd = { lapsing, outlasting: 0, covered, carried };
  carryOvers.forEach(({ parts = [] }, index) =>
    parts.forEach((part, partIndex) => {
      const use = partUses?.[index]?.[partIndex];
      if (!use || use.expired) return;
      if (part.useBy !== null && part.useBy <= bounds.end) {
        atEnd.lapsing += use.unused;
      } else if (part.protectorTypeId === null) {
        // A second Tier's, or days carried passing through: carried, not
        // Protected (ADR 0088). Kept for good, it stays in what's left.
        if (part.useBy !== null || cutFrom) atEnd.carried += use.unused;
      } else {
        atEnd.outlasting += use.unused;
      }
    }),
  );
  const { carried: outlastingCarried, ...rest } = atEnd;
  return outlastingCarried > 0 ? { ...rest, carried: outlastingCarried } : rest;
}

/** What a request leaves of one Leave year's Balance. */
export interface Leaves {
  year: number;
  bounds: LeaveYearBounds;
  /** What its figures are in: its Balance's unit, days where not given. */
  unit?: DayUnit;
  /** The days it counts in that Leave year, in hours their minutes. */
  days: number;
  /** What the Balance comes to with them, below nothing when overdrawn. */
  left: number;
  /** How many of its days are more than was left, or 0. */
  more: number;
  /** The largest shortfall on any of the request's days in this Leave year. */
  beforeEarned?: { on: string; more: number };
  /**
   * Where the Type has unexpired carried days left in the Leave year, what
   * each pot goes from and to: carried days first, then this year's.
   */
  pots?: Pots;
  /**
   * Where its Allowance rests on a Step still to come: that Step, and
   * whether the year has only a part of what it gives.
   */
  stepToCome?: ReachedStep & { proRated: boolean };
  /** What's to come and when, where the Leave year gives nothing yet. */
  noneYet?: NoneYet;
}

/** What a request takes of one pot of a Balance, and what it goes from and to. */
export interface Pot {
  /** The request's days it takes. */
  days: number;
  /** What's left of it before the request. */
  from: number;
  /** What's left of it with the request, below nothing when overdrawn. */
  to: number;
}

/** A Carry-over's unexpired days as a pot a request takes from. */
export interface CarriedPot extends Pot {
  /** The last day they may be used, or none where they never expire. */
  expiryDate: string | null;
  /** Whether the request has days after `expiryDate`, which can't come from it. */
  afterExpiry: boolean;
  /** For a part of a Carry-over's Protected days, the Type that protected it. */
  protectedBy?: string;
  /**
   * The Leave year its days were left in, where the Balance holds days
   * carried from more than one, as its rows say (ADR 0088).
   */
  leftIn?: LeaveYearBounds;
}

/**
 * What a request takes of each pot of a Leave year's Balance, in the order
 * it uses them (ADR 0085): carried days, Protected days that lapse in the
 * year among them, soonest first; this year's; then Protected days that
 * outlast the year, where it takes any.
 */
export interface Pots {
  carried: CarriedPot[];
  thisYears: Pot;
  outlasting?: CarriedPot[];
}

/**
 * How much more Standing Time off `days` holds up to and including `on`
 * than `balance` will have earned by then, as its unit says it: to two
 * places of a day, or to the minute; nothing or less when it's earned.
 */
function moreThanEarned(
  balance: Balance,
  days: readonly { date: string; amount: number }[],
  on: string,
) {
  const used = days.reduce(
    (sum, day) => (day.date <= on ? sum + day.amount : sum),
    0,
  );
  return shownIn(balance.unit)(used - earnedBy(balance, on));
}

/**
 * What a request of the Type `typeId`, counting `counted` days, leaves of
 * each Leave year's Balance it falls in, in date order: nothing for a
 * Type with no Balance, nor for a Leave year without one in `balances`.
 * With `awaiting`, the request is Requested already, so the Balances
 * count it: what it leaves is each Balance as it stands, as its card says
 * to the Approver deciding it.
 */
export function leavesOf(
  balances: readonly Balance[],
  typeId: string,
  counted: readonly { date: string; amount: number; minutes: number }[],
  { awaiting = false }: { awaiting?: boolean } = {},
): Leaves[] {
  const leaves: Leaves[] = [];
  for (const balance of balances) {
    if (balance.type.id !== typeId) continue;
    const { start, end } = balance.bounds;
    const { unit } = balance;
    // In hours, each day's minutes.
    const inUnit = counted
      .filter(({ date }) => date >= start && date <= end)
      .map(dayInUnit(unit));
    const days = inUnit.reduce((total, { amount }) => total + amount, 0);
    if (days === 0) continue;
    const left = awaiting ? balance.left : balance.left - days;
    const pots = awaiting ? undefined : potsOf(balance, inUnit);
    let beforeEarned: Leaves["beforeEarned"];
    if (balance.standing) {
      const withRequest = awaiting
        ? balance.standing
        : [...balance.standing, ...inUnit];
      for (const { date } of inUnit) {
        const more = moreThanEarned(balance, withRequest, date);
        if (more > (beforeEarned?.more ?? 0)) beforeEarned = { on: date, more };
      }
    }
    leaves.push({
      year: balance.year,
      bounds: balance.bounds,
      ...(unit === "hours" ? { unit } : {}),
      days,
      left,
      more: Math.min(days, Math.max(0, -left)),
      ...(beforeEarned && { beforeEarned }),
      ...(pots ? { pots } : {}),
      ...(balance.stepToCome && {
        stepToCome: {
          ...balance.stepToCome,
          proRated: balance.entitlement.proRated !== undefined,
        },
      }),
      ...(balance.noneYet && { noneYet: balance.noneYet }),
    });
  }
  return leaves.sort((a, b) => a.bounds.start.localeCompare(b.bounds.start));
}

/**
 * Whether a Balance's carried days are labelled by the Leave year they
 * were left in (ADR 0088): once its rows of them, its ordinary days
 * carried and the parts beyond them as `balanceRowsOf` counts them, come
 * from more than one.
 */
const labelledByYear = ({
  carryOvers = [],
  uses = [],
  partUses = [],
}: Pick<Entitlement, "carryOvers" | "uses" | "partUses">) =>
  new Set(
    carryOvers.flatMap((carryOver, index) => [
      ...(carryOver.days > 0 && uses[index] ? [carryOver.yearFirstDay] : []),
      ...(carryOver.parts ?? []).flatMap((part, partIndex) =>
        part.days > 0 && partUses[index]?.[partIndex]
          ? [part.carriedFrom ?? carryOver.yearFirstDay]
          : [],
      ),
    ]),
  ).size > 1;

/** A pot of carried days left unused, before a request takes from it. */
interface UnusedPot {
  anchor: string;
  unused: number;
  expiryDate: string | null;
  /** Whether it's a part of a Carry-over, rather than its ordinary days. */
  part: boolean;
  /** The first day of the Leave year its days were left in. */
  carriedFrom: string;
  protectedBy?: string;
  leftIn?: LeaveYearBounds;
}

/**
 * The unused pots of `entitlement`'s carried days, in the order Standing
 * Time off uses them (ADR 0085, 0088): the days carried by the ordinary
 * rule and the parts that lapse by the year's end (`bounds`), soonest
 * first where there are parts, with ordinary days kept for good; then the
 * days carried that outlast it, ordinary or parts, soonest first. On the
 * same day, the oldest year's first, then a Carry-over's ordinary days
 * before its parts. In a cut-down year, "by the year's end" is by when its
 * own days lapse (`ownDaysLastTo`). None expired, used up or carried as a
 * deficit. Each says the year it came from where the Balance's rows do.
 */
function unusedPotsOf({
  entitlement: { carryOvers = [], uses = [], partUses = [] },
  bounds,
  cutFrom,
}: Balance) {
  const ordinary: UnusedPot[] = [];
  const parts: UnusedPot[] = [];
  const byYear = labelledByYear({ carryOvers, uses, partUses });
  const leftIn = (year: LeaveYearBounds) => (byYear ? { leftIn: year } : {});
  carryOvers.forEach((carryOver, index) => {
    const use = uses[index];
    if (carryOver.days > 0 && use && !use.expired && use.unused > 0) {
      ordinary.push({
        anchor: carryOver.anchor,
        unused: use.unused,
        expiryDate: use.expiryDate,
        part: false,
        carriedFrom: carryOver.yearFirstDay,
        ...leftIn(carriedYearOf({}, carryOver)),
      });
    }
    (carryOver.parts ?? []).forEach((part, partIndex) => {
      const partUse = partUses[index]?.[partIndex];
      if (!partUse || partUse.expired || partUse.unused <= 0) return;
      const carriedFrom = part.carriedFrom ?? carryOver.yearFirstDay;
      // A second Tier's days go as the first's do, by their date.
      (isTierPart(part) || isKeptForGood(part) ? ordinary : parts).push({
        anchor: carryOver.anchor,
        unused: partUse.unused,
        expiryDate: part.useBy,
        part: true,
        carriedFrom,
        ...(part.protectorName === null
          ? {}
          : { protectedBy: part.protectorName }),
        ...leftIn(carriedYearOf(part, carryOver)),
      });
    });
  });
  const ownLastTo = ownDaysLastTo(bounds, cutFrom);
  const lapsesInYear = ({ expiryDate }: UnusedPot) =>
    expiryDate !== null && expiryDate <= ownLastTo;
  const outlastsYear = ({ expiryDate }: UnusedPot) =>
    expiryDate !== null && expiryDate > ownLastTo;
  const usedFirst = ordinary.filter((pot) => !outlastsYear(pot));
  const soonest = (a: UnusedPot, b: UnusedPot) =>
    (a.expiryDate ?? "9999-12-31") < (b.expiryDate ?? "9999-12-31")
      ? -1
      : (a.expiryDate ?? "9999-12-31") > (b.expiryDate ?? "9999-12-31")
        ? 1
        : a.carriedFrom < b.carriedFrom
          ? -1
          : a.carriedFrom > b.carriedFrom
            ? 1
            : Number(a.part) - Number(b.part);
  // Without Protected days, the order they were carried in, as always.
  const carried =
    parts.length === 0
      ? usedFirst
      : [...usedFirst, ...parts.filter(lapsesInYear)].sort((a, b) =>
          lapsesInYear(a) === lapsesInYear(b)
            ? soonest(a, b)
            : lapsesInYear(a)
              ? -1
              : 1,
        );
  return {
    carried,
    outlasting: [
      ...ordinary.filter(outlastsYear),
      ...parts.filter((pot) => !lapsesInYear(pot)),
    ].sort(soonest),
  };
}

/**
 * What a request not yet counted, of `counted` days, takes of each pot of
 * `balance` (ADR 0073, 0085): of each pot of carried days unexpired and
 * unused, soonest to lapse first, its days from the anchor to the expiry
 * date; then the rest of this year's own; then, once that's used up, of
 * each part of the Protected days that outlast the year. None where the
 * Balance has no unexpired carried days left, nor Protected days it takes.
 */
function potsOf(
  balance: Balance,
  counted: readonly { date: string; amount: number }[],
): Pots | undefined {
  const { start, end } = balance.bounds;
  const unused = unusedPotsOf(balance);
  const inYear = counted.filter(({ date }) => date >= start && date <= end);
  const carried: CarriedPot[] = [];
  let unusedBefore = 0;
  let fromCarried = 0;
  for (const pot of unused.carried) {
    const { expiryDate } = pot;
    const inWindow = inYear
      .filter(
        ({ date }) =>
          date >= pot.anchor && (expiryDate === null || date <= expiryDate),
      )
      .reduce((total, { amount }) => total + amount, 0);
    // Carried days are used in order: what an earlier pot took is gone.
    const days = Math.min(pot.unused, Math.max(0, inWindow - fromCarried));
    unusedBefore += pot.unused;
    fromCarried += days;
    carried.push({
      days,
      from: pot.unused,
      to: pot.unused - days,
      expiryDate,
      afterExpiry:
        expiryDate !== null && inYear.some(({ date }) => date > expiryDate),
      ...(pot.protectedBy === undefined
        ? {}
        : { protectedBy: pot.protectedBy }),
      ...(pot.leftIn && { leftIn: pot.leftIn }),
    });
  }
  const total = inYear.reduce((sum, { amount }) => sum + amount, 0);
  const outlastingUnused = unused.outlasting.reduce(
    (sum, pot) => sum + pot.unused,
    0,
  );
  // What's left of the Balance less its unexpired carried days is this
  // year's own: the carried days lapsed are already off it.
  const from = balance.left - unusedBefore - outlastingUnused;
  let rest = total - fromCarried;
  let days = Math.min(rest, Math.max(0, from));
  rest -= days;
  const outlasting: CarriedPot[] = [];
  for (const pot of unused.outlasting) {
    const taken = Math.min(pot.unused, rest);
    rest -= taken;
    if (taken > 0) {
      outlasting.push({
        days: taken,
        from: pot.unused,
        to: pot.unused - taken,
        expiryDate: pot.expiryDate,
        afterExpiry: false,
        ...(pot.protectedBy === undefined
          ? {}
          : { protectedBy: pot.protectedBy }),
        ...(pot.leftIn && { leftIn: pot.leftIn }),
      });
    }
  }
  // Beyond them all, it goes over this year's.
  days += rest;
  if (carried.length === 0 && outlasting.length === 0) return undefined;
  return {
    carried,
    thisYears: { days, from, to: from - days },
    ...(outlasting.length > 0 ? { outlasting } : {}),
  };
}

/**
 * For an Approver deciding a request awaiting a decision, of the Type
 * `typeId` and `counted` days, a line for each Carry-over it uses days of
 * that would otherwise lapse in the year: what Standing `days` use of it on `today`
 * with the request, against without it. Nothing for carried days that
 * never expire or have expired, nor where the request uses none of them.
 */
export function carriedUsedText(
  balances: readonly Balance[],
  typeId: string,
  counted: readonly { date: string; amount: number; minutes: number }[],
  days: readonly StandingDay[],
  today: string,
): string[] {
  return balances.flatMap(({ type, bounds, cutFrom, entitlement, unit }) => {
    if (type.id !== typeId) return [];
    const within = ({ date }: { date: string }) =>
      date >= bounds.start && date <= bounds.end;
    // Each day as the Balance's unit counts it: in hours, its minutes.
    const inUnit = dayInUnit(unit);
    const daysText = (amount: number) => amountText(amount, unit);
    // The year's Standing days without the request's: its own days taken
    // off, as negative amounts the use sums.
    const without = [
      ...days.filter((day) => day.typeId === typeId && within(day)),
      ...counted.filter(within).map(({ date, amount, minutes }) => ({
        typeId,
        date,
        amount: -amount,
        minutes: -minutes,
      })),
    ].map(inUnit);
    const { carryOvers = [], uses = [], partUses } = entitlement;
    if (partUses) {
      // With Protected days, use goes soonest to lapse first across them
      // all (ADR 0085): worked out again without the request.
      const positive = carryOvers.reduce(
        (sum, { days }) => sum + Math.max(0, days),
        0,
      );
      const kept = carryOvers.reduce(
        (sum, carryOver) => sum + partsTotalOfCarryOver(carryOver),
        0,
      );
      const was = yearUsesOf({
        carryOvers,
        own: entitlement.days + (entitlement.lapse ?? 0) - positive - kept,
        days: without,
        bounds,
        cutFrom,
        today,
      });
      const lapsing = (use: CarriedUse | undefined) =>
        use !== undefined &&
        !use.expired &&
        use.expiryDate !== null &&
        use.expiryDate <= bounds.end;
      return carryOvers.flatMap((carryOver, index) => {
        const use = uses[index];
        const ordinary =
          lapsing(use) && use!.used - was.uses[index]!.used > 0
            ? [
                `Uses ${daysText(use!.used - was.uses[index]!.used)} carried over, which lapse after ${shortDayText(use!.expiryDate!)}.`,
              ]
            : [];
        return [
          ...ordinary,
          ...(carryOver.parts ?? []).flatMap((part, partIndex) => {
            const partUse = partUses[index]?.[partIndex];
            const saved =
              (partUse?.used ?? 0) -
              (was.partUses[index]?.[partIndex]?.used ?? 0);
            return lapsing(partUse) && saved > 0
              ? [
                  `Uses ${daysText(saved)} ${partSourceText(part, carryOver)}, which lapse after ${shortDayText(partUse!.expiryDate!)}.`,
                ]
              : [];
          }),
        ];
      });
    }
    return carryOvers.flatMap((carryOver, index) => {
      const use = uses[index];
      // Days that outlast the year lapse nothing in it (ADR 0088).
      if (
        !use ||
        use.expired ||
        use.expiryDate === null ||
        use.expiryDate > bounds.end
      ) {
        return [];
      }
      const saved = use.used - carriedUseOf(carryOver, without, today).used;
      return saved > 0
        ? [
            `Uses ${daysText(saved)} carried over, which lapse after ${shortDayText(use.expiryDate)}.`,
          ]
        : [];
    });
  });
}

/**
 * A Balance's days left as the pages say them: "3 days left", "2 days
 * over"; in hours, minutes, "74h 19m left", "−3h 15m left" below nothing.
 */
export const leftText = (left: number, unit: DayUnit = "days") =>
  unit === "hours"
    ? `${hoursText(left)} left`
    : left < 0
      ? `${daysText(-left)} over`
      : `${daysText(left)} left`;

/** Signed days as a sum shows them: "+3", "−2" (a real minus sign). */
export const signedText = (days: number, unit: DayUnit = "days") =>
  unit === "hours"
    ? `${days < 0 ? "−" : "+"}${hoursText(Math.abs(days))}`
    : days < 0
      ? `−${shownDays(-days)}`
      : `+${shownDays(days)}`;

/**
 * An Entitlement's sum, where it isn't simply the Allowance: the
 * Allowance, what pro-rating brings it to, the days carried over into it
 * and any of them lapsed, then each Adjustment, signed: "30 → 27.5
 * pro-rated +3", "28 +3 carried −2 lapsed". Nothing when it's the
 * Allowance alone.
 */
export function sumText(
  entitlement: Entitlement,
  unit: DayUnit = "days",
): string | undefined {
  const figure = (amount: number) =>
    unit === "hours" ? hoursText(amount) : String(shownDays(amount));
  const signed = (amount: number) => signedText(amount, unit);
  const {
    allowance,
    proRated,
    paused,
    floatingHolidays = 0,
    adjustments = [],
    carryOvers = [],
    lapse = 0,
  } = entitlement;
  const carried = carryOvers.filter(({ days }) => days !== 0);
  const kept = carryOvers.flatMap(({ parts = [] }) =>
    parts.filter(({ days }) => days > 0),
  );
  if (
    !proRated &&
    !paused &&
    floatingHolidays === 0 &&
    adjustments.length === 0 &&
    carried.length === 0 &&
    kept.length === 0
  ) {
    return undefined;
  }
  const parts = [figure(allowance)];
  if (proRated) {
    parts.push(`→ ${figure(proRatedDaysOf(entitlement))} pro-rated`);
  }
  if (paused) {
    parts.push(`${signed(-(paused.cut - (paused.roundedUp ?? 0)))} paused`);
  }
  if (floatingHolidays > 0) {
    parts.push(`${signed(floatingHolidays)} Holidays`);
  }
  parts.push(...carried.map(({ days }) => `${signed(days)} carried`));
  parts.push(...kept.map(({ days }) => `${signed(days)} protected`));
  if (lapse > 0) parts.push(`${signed(-lapse)} lapsed`);
  parts.push(...adjustments.map(({ days }) => signed(days)));
  return parts.join(" ");
}

/**
 * What an Entitlement's Allowance comes to pro-rated, before the Floating
 * Holidays, the Carry-overs, their Lapse and the Adjustments added to it.
 */
export const proRatedDaysOf = ({
  days,
  paused,
  floatingHolidays = 0,
  adjustments = [],
  carryOvers = [],
  lapse = 0,
}: Entitlement) =>
  days -
  floatingHolidays -
  sumOf(adjustments) -
  sumOf(carryOvers) -
  carriedProtectedOf(carryOvers) +
  lapse +
  (paused?.cut ?? 0) -
  (paused?.roundedUp ?? 0);

/** When an Adjustment was made, as its sentence says it: "2 Mar 2026". */
const madeAtText = (madeAt: string) => shortDayText(madeAt.slice(0, 10));

/** One Adjustment in a sentence: who added or took away what, when and why. */
const adjustmentText = (adjustment: Adjustment) =>
  `${adjustment.madeBy.name} ${adjustment.days < 0 ? "took away" : "added"} ${amountText(Math.abs(adjustment.days), adjustment.unit ?? "days")} on ${madeAtText(adjustment.madeAt)}: “${adjustment.reason}”.`;

/**
 * Whether the day an Entitlement's pro-rating runs from is the one after a
 * Waiting period in which nothing is earned, not the Start date.
 */
export const runsFromWait = ({ proRated, waitingPeriod }: Entitlement) =>
  waitingPeriod?.variant === "nothingUntilEnd" &&
  proRated?.from === waitingPeriod.yoursFrom;

/**
 * How `entitlement` of the Type `typeName` is made up, in sentences: the
 * Allowance a Leave year, where the Start date or the Leaving date
 * pro-rates it what it comes to and why, or a Waiting period that a
 * Leaving date cuts short gives none of it, how many Floating Holidays it
 * has, and each Adjustment with its days, reason, who and when, in the
 * Leave year `leaveYear`, or a whole one where not given.
 * Worded alike for the Worker and their Approver.
 */
export function madeUpText(
  typeName: string,
  entitlement: Entitlement,
  unit: DayUnit = "days",
  leaveYear?: Pick<WorkerLeaveYear, "bounds" | "cutFrom">,
) {
  const {
    allowance,
    proRated,
    paused,
    floatingHolidays,
    adjustments = [],
    carryOvers = [],
    uses,
    partUses,
  } = entitlement;
  const days = proRatedDaysOf(entitlement);
  const sentences = [
    allowance === 0
      ? `The Policy gives no ${typeName} a Leave year.`
      : `The Policy gives ${amountText(allowance, unit)} of ${typeName} a Leave year.`,
  ];
  const { waitingPeriod } = entitlement;
  if (waitingPeriod?.cutShortBy && allowance > 0) {
    sentences.push(
      `The Leaving date, ${shortDayText(waitingPeriod.cutShortBy)}, comes before the Waiting period is over on ${shortDayText(addDays(waitingPeriod.yoursFrom, -1))}, so none of it became theirs.`,
    );
  } else if (proRated && allowance > 0) {
    sentences.push(
      proRatedText(proRated, days, unit, runsFromWait(entitlement)),
    );
  }
  if (paused) sentences.push(pausedText(paused, unit, days));
  if (floatingHolidays !== undefined) {
    sentences.push(floatingText(floatingHolidays, cutWhileEmployed(proRated)));
  }
  carryOvers.forEach((carryOver, index) => {
    sentences.push(...carriedText(carryOver, uses?.[index]));
    (carryOver.parts ?? []).forEach((part, partIndex) =>
      sentences.push(
        ...protectedText(
          carryOver,
          part,
          partUses?.[index]?.[partIndex],
          leaveYear
            ? ownDaysLastTo(leaveYear.bounds, leaveYear.cutFrom)
            : expiryDateOf(carryOver.anchor, 12)!,
        ),
      ),
    );
  });
  sentences.push(...adjustments.map(adjustmentText));
  return sentences;
}

/**
 * The days Accrual was paused in a sentence: how many, by which Types'
 * Time off, from when to when, and what they took off the year; in a
 * closed year, what that's rounded up to from what the Allowance came to
 * (`proRated`).
 */
export function pausedText(
  { runs, days, cut, roundedUp }: NonNullable<Entitlement["paused"]>,
  unit: DayUnit = "days",
  proRated = 0,
) {
  const each = runs.map(
    ({ from, to, typeName }) =>
      `${typeName} from ${shortDayText(from)} to ${shortDayText(to)}`,
  );
  const listed =
    each.length === 1
      ? each[0]!
      : `${each.slice(0, -1).join(", ")} and ${each.at(-1)!}`;
  if (roundedUp === undefined) {
    return `Accrual pauses on ${daysText(days)}, while on ${listed}, so it earns ${amountText(cut, unit)} less.`;
  }
  const rounded = roundedUp > 1e-9;
  const figure = proRated - cut + roundedUp;
  return `Accrual paused on ${daysText(days)}, while on ${listed}, so it earns ${amountText(cut, unit)} less${rounded ? `, rounded up to ${unit === "hours" ? hoursText(figure) : shownDays(figure)}` : ""}.`;
}

/**
 * Whether the Start date or the Leaving date cut a Leave year short, by how
 * it's `proRated`: not where it's only cut down to start later (ADR 0106).
 */
export const cutWhileEmployed = (proRated: ProRating | undefined) =>
  proRated !== undefined &&
  ((proRated.from !== undefined && !proRated.cutDown) ||
    proRated.to !== undefined);

/**
 * An Entitlement's Floating Holidays in a sentence: how many Holidays fall
 * on a Working day in the Leave year, while employed where the Start date
 * or the Leaving date cuts it short.
 */
export function floatingText(count: number, cut: boolean) {
  const when = `${cut ? "while employed " : ""}this Leave year`;
  if (count === 0) {
    return `Holidays float, but none falls on a Working day ${when}.`;
  }
  return `Holidays float: ${count} ${count === 1 ? "falls" : "fall"} on a Working day ${when}, adding ${daysText(count)}.`;
}

/**
 * A Carry-over in sentences: what carried over, from which Leave year and
 * why that many, and, given how Time off uses it, that carried days are
 * used first and until when, and what will lapse or did. A deficit says
 * what it took off; nothing carried says nothing.
 */
function carriedText(carryOver: CarryOver, use: CarriedUse | undefined) {
  const { days, leftOver, rule, yearLastDay } = carryOver;
  // Its amounts in its unit: in hours, minutes.
  const daysText = amountsTextOf(carryOver);
  const from = `the Leave year to ${shortDayText(yearLastDay)}`;
  if (days < 0) {
    return [
      `${daysText(-days)} taken off: ${from} ended ${daysText(-days)} over, and ${carryOver.cutFrom ? "a Leave year cut down carries it over" : "the Policy carries a deficit over"}.`,
    ];
  }
  if (days === 0) return [];
  // What was left beside the Protected days, which are filled first.
  const kept = partsTotalOfCarryOver(carryOver);
  const rest = leftOver - kept;
  const beside = kept > 0 ? " beside the Protected days" : "";
  const why =
    rest > days
      ? `${daysText(rest)} ${rest === 1 ? "was" : "were"} left${beside}, and the Policy carried over up to ${daysText(capAmount(rule.tiers[0].cap))}.`
      : `all that was left${beside}.`;
  const sentences = [`${daysText(days)} carried over from ${from}: ${why}`];
  if (!use) return sentences;
  const { expiryDate, used, unused, expired } = use;
  if (expiryDate === null) {
    sentences.push("Carried-over days are used first, and never expire.");
  } else if (expired) {
    sentences.push(
      unused > 0
        ? `They could be used until ${shortDayText(expiryDate)}. ${used === 0 ? "None" : daysText(used)} ${used === 1 ? "was" : "were"} used by then, so ${daysText(unused)} lapsed.`
        : `They could be used until ${shortDayText(expiryDate)}, and all were.`,
    );
  } else {
    const first = `Carried-over days are used first, until ${shortDayText(expiryDate)}.`;
    sentences.push(
      unused === 0
        ? `${first} Time off up to then uses them all, so none will lapse.`
        : used === 0
          ? `${first} No Time off up to then uses them, so ${daysText(unused)} will lapse unless taken by then.`
          : `${first} Time off up to then uses ${daysText(used)} of them, so ${daysText(unused)} will lapse unless more is taken by then.`,
    );
  }
  return sentences;
}

/**
 * A part of a Carry-over's Protected days in sentences (ADR 0085): what
 * was kept, for which protecting Type and from which Leave year, and,
 * given how Time off uses it, when it's used and until when, and what
 * will lapse or did, in a Leave year whose own days last to `ownLastTo`.
 * A part that kept nothing says nothing.
 */
function protectedText(
  carryOver: CarryOver,
  part: CarryOverPart,
  use: CarriedUse | undefined,
  ownLastTo: string,
) {
  const { yearLastDay } = carryOver;
  // Its amounts in its unit: in hours, minutes.
  const daysText = amountsTextOf(carryOver);
  if (part.days <= 0) return [];
  const from = `the Leave year to ${shortDayText(yearLastDay)}`;
  const sentences = [
    part.passing
      ? `${daysText(part.days)} ${partSourceText(part, carryOver)}, passed through from ${from}.`
      : `${daysText(part.days)} protected by ${part.protectorName} from ${from}.`,
  ];
  if (!use) return sentences;
  const { expiryDate, used, unused, expired } = use;
  if (expiryDate === null) {
    sentences.push(
      isKeptForGood(part)
        ? "Carried-over days are used first, and never expire."
        : "They’re used after this year’s own, and never expire: what’s left of them carries over.",
    );
  } else if (expired) {
    sentences.push(
      unused > 0
        ? `They could be used until ${shortDayText(expiryDate)}. ${used === 0 ? "None" : daysText(used)} ${used === 1 ? "was" : "were"} used by then, so ${daysText(unused)} lapsed.`
        : `They could be used until ${shortDayText(expiryDate)}, and all were.`,
    );
  } else if (expiryDate > ownLastTo) {
    sentences.push(
      `They’re used after this year’s own, and what’s left of them carries over, to use by ${shortDayText(expiryDate)}.`,
    );
  } else {
    const first = `They’re used before this year’s own, until ${shortDayText(expiryDate)}`;
    sentences.push(
      unused === 0
        ? `${first}, and Time off up to then uses them all.`
        : `${first}: ${daysText(unused)} will lapse unless taken by then.`,
    );
  }
  return sentences;
}

/**
 * A row of carried days: an ordinary Carry-over's ("Carried over") or a
 * part of its Protected days' ("Protected by Sickness") or of days carried
 * passing through ("Carried over"), the days carried, what's left of them,
 * its date. Where the rows come from more than one Leave year, each says
 * which ("Carried from 2027", "Protected by Sickness, from the year to 14
 * Jul 2027").
 */
export interface CarriedRow {
  label: string;
  days: number;
  left: number;
  /** "use by 31 Mar", "all in use", "never expire", "3 days lapsed on 31 Mar"… */
  date: string;
  /** Whether the date is a warning: some are unused before it. */
  warn: boolean;
}

/** A Balance's card in rows (ADR 0073), carried days used first. */
export interface BalanceRows {
  /**
   * Fraction across the bar and the line beneath it, only on Accrual or in a
   * Waiting period, and not in a Leave year that gives nothing (`noneYet`).
   */
  accrual?: { tick: number; line: string };
  /**
   * An amber line for each piece of Standing Time off beyond what will
   * have been earned by its last day, only on Accrual and where there's
   * one, saying whether it's awaiting a decision.
   */
  beyondEarned?: { line: string; awaiting: boolean }[];
  /**
   * A Carried over row for each Carry-over of days into the year, and a
   * row for each part of their Protected days that lapses by the year's
   * end: all used before This year's.
   */
  carried: CarriedRow[];
  /**
   * A row for each part of their Protected days that outlasts the year,
   * used after This year's (ADR 0085).
   */
  outlasting: CarriedRow[];
  /**
   * This year's own: the days of the Entitlement that aren't carried,
   * less a deficit carried, and what's left of them; with the deficit,
   * how it reads ("25 less 2 days over last year").
   */
  thisYears: { days: number; left: number; deficit?: string };
}

/**
 * The earned figure and next share behind the Balance card. In a Waiting
 * period that credits anything once it's over, the next is all of that,
 * on the first day after it (`allYoursOn`).
 */
export function accrualOf(
  balance: Balance,
  today: string,
): { earned: number; next: Share | null; allYoursOn?: string } | undefined {
  const { shares, leavingDate, waitingPeriod } = balance.entitlement;
  if (!shares || today > (leavingDate ?? balance.bounds.end)) return undefined;
  const earned = earnedBy(balance, today);
  if (waitingPeriod && today < waitingPeriod.yoursFrom) {
    const on = waitingPeriod.yoursFrom;
    const credited = earnedBy(balance, on);
    if (credited > 0) {
      return {
        earned,
        next: { on, amount: credited },
        allYoursOn: on,
      };
    }
  }
  return {
    earned,
    // A month wholly paused earns nothing, so isn't the next share.
    next: shares.find(({ on, amount }) => on > today && amount > 0) ?? null,
  };
}

function accrualRowOf(
  balance: Balance,
  today: string,
  carried: number,
  used: number,
) {
  const accrual = accrualOf(balance, today);
  // "None yet" says it where the Leave year gives nothing.
  if (!accrual || balance.noneYet) return undefined;
  const { earned, next, allYoursOn } = accrual;
  const { days } = balance.entitlement;
  // Carried days have their own bars. This year's bar stretches to fit
  // all the Time off it covers when the Worker is over.
  const whole = Math.max(days - carried, used);
  const shown = shownIn(balance.unit);
  const figure = (amount: number) =>
    balance.unit === "hours" ? hoursText(shown(amount)) : String(shown(amount));
  const moreOn = ({ on, amount }: Share) =>
    `${figure(amount)} more on ${dayMonthText(on)}${
      on === balance.entitlement.leavingDate ? ", your Leaving date" : ""
    }`;
  let more = next ? ` · ${moreOn(next)}` : "";
  if (allYoursOn && next) {
    // "All" only when what's credited is the whole Entitlement; short of
    // it, the share after follows.
    const all = shown(next.amount) >= shown(days);
    const after = all
      ? undefined
      : balance.entitlement.shares?.find(
          ({ on, amount }) => on > allYoursOn && amount > 0,
        );
    more = ` · ${all ? "All " : ""}${figure(next.amount)} is yours on ${shortDayText(allYoursOn)}, once the Waiting period is over${
      after ? `, then ${moreOn(after)}` : ""
    }`;
  }
  return {
    tick: whole > 0 ? Math.max(0, earned - carried) / whole : 0,
    line: `Earned so far ${figure(earned)} of ${figure(days)}${more}`,
  };
}

/** A piece of Standing Time off, as a Balance card lists it. */
export interface StandingPiece {
  typeId: string;
  state: StandingDay["state"];
  firstDay: string;
  /** Its last day, or `null` while it has no end date. */
  lastDay: string | null;
  arrivalId?: string | null;
  occasionId?: string | null;
}

/**
 * Each of `timeOff` of `balance`'s Type whose Standing Time off up to its
 * last day in the Leave year is more than will have been earned by then,
 * with how much more (`more`), in date order: none without Accrual, nor
 * for an Arrival's or an Occasion's, which the Balance doesn't count. An
 * open piece's last day is `today`.
 */
export function beyondEarnedOf<T extends StandingPiece>(
  balance: Balance,
  timeOff: readonly T[],
  today: string,
) {
  const { standing } = balance;
  if (!standing) return [];
  const { start, end } = balance.bounds;
  return timeOff
    .filter(
      (piece) => piece.typeId === balance.type.id && countsAsItsType(piece),
    )
    .flatMap((piece) => {
      const last = piece.lastDay ?? today;
      if (last < start || piece.firstDay > end) return [];
      const more = moreThanEarned(balance, standing, last > end ? end : last);
      return more > 0 ? [{ ...piece, lastDay: last, more }] : [];
    })
    .sort((a, b) => (a.firstDay < b.firstDay ? -1 : 1));
}

/** How a Balance card says a piece of Standing Time off stands. */
const pieceStateText = (
  { state, lastDay }: { state: StandingDay["state"]; lastDay: string },
  today: string,
) =>
  state === "requested"
    ? "awaiting a decision"
    : lastDay < today
      ? "taken"
      : "booked";

/**
 * `balance` as its card's rows on `today`: each Carry-over of days into
 * the year as its own pot, used first, and This year's. A card with
 * neither a Carried over row nor a deficit is the single row it was.
 * Under Accrual, a line for each of the Worker's Standing `timeOff` beyond
 * what will have been earned by its last day.
 */
export function balanceRowsOf(
  balance: Balance,
  today: string,
  timeOff: readonly StandingPiece[] = [],
): BalanceRows {
  const { entitlement, taken, booked, awaiting, bounds, cutFrom } = balance;
  const ownLastTo = ownDaysLastTo(bounds, cutFrom);
  const { carryOvers = [], uses = [], partUses = [] } = entitlement;
  const carried: { row: CarriedRow; order: string; from: string }[] = [];
  const outlasting: typeof carried = [];
  // Once there's more than one, each says the year it came from.
  const byYear = labelledByYear(entitlement);
  let counted = 0;
  let used = 0;
  let deficit = 0;
  carryOvers.forEach((carryOver, index) => {
    const use = uses[index];
    if (carryOver.days < 0) deficit -= carryOver.days;
    if (carryOver.days > 0 && use) {
      counted += carryOver.days - use.lapse;
      used += use.used;
      // Ordinary carried days are used before the year's own, unless they
      // outlast it (ADR 0088), when they're used after it, their date in
      // a later year.
      const outlastsYear =
        use.expiryDate !== null && use.expiryDate > bounds.end;
      const usedAfter = use.expiryDate !== null && use.expiryDate > ownLastTo;
      (usedAfter ? outlasting : carried).push({
        order: use.expiryDate ?? bounds.end,
        from: carryOver.yearFirstDay,
        row: {
          label: byYear
            ? `Carried from ${carriedYearText(carriedYearOf({}, carryOver))}`
            : "Carried over",
          days: carryOver.days,
          left: use.expired ? 0 : use.unused,
          ...carriedDateOf(
            use,
            today,
            outlastsYear ? fullDayText : dayMonthText,
            balance.unit,
          ),
        },
      });
    }
    (carryOver.parts ?? []).forEach((part, partIndex) => {
      const partUse = partUses[index]?.[partIndex];
      if (part.days <= 0 || !partUse) return;
      counted += part.days - partUse.lapse;
      used += partUse.used;
      const from = part.carriedFrom ?? carryOver.yearFirstDay;
      const leftIn = carriedYearText(carriedYearOf(part, carryOver));
      const row = {
        label:
          part.protectorName === null
            ? byYear
              ? `Carried from ${leftIn}`
              : "Carried over"
            : `Protected by ${part.protectorName}${byYear ? `, from ${leftIn}` : ""}`,
        days: part.days,
        left: partUse.expired ? 0 : partUse.unused,
        ...carriedDateOf(partUse, today, fullDayText, balance.unit),
      };
      // A second Tier's kept for good go as the first's do.
      const usedFirst =
        part.useBy === null ? isKeptForGood(part) : part.useBy <= ownLastTo;
      (usedFirst ? carried : outlasting).push({
        order: part.useBy ?? "9999-12-31",
        from,
        row,
      });
    });
  });
  const inOrder = (rows: typeof carried) =>
    rows
      .map((entry, index) => ({ ...entry, index }))
      .sort((a, b) =>
        a.order < b.order
          ? -1
          : a.order > b.order
            ? 1
            : a.from < b.from
              ? -1
              : a.from > b.from
                ? 1
                : a.index - b.index,
      )
      .map(({ row }) => row);
  const days = entitlement.days - counted;
  const usedThisYear = taken + booked + awaiting - used;
  const accrual = accrualRowOf(balance, today, counted, usedThisYear);
  const beyondEarned = beyondEarnedOf(balance, timeOff, today).map((piece) => ({
    line: `${dayMonthText(piece.firstDay)} – ${dayMonthText(piece.lastDay)} (${pieceStateText(piece, today)}): ${potAmountText(piece.more, balance.unit)} more than will have been earned by ${dayMonthText(piece.lastDay)}`,
    awaiting: piece.state === "requested",
  }));
  return {
    ...(accrual && { accrual }),
    ...(beyondEarned.length > 0 && { beyondEarned }),
    carried: inOrder(carried),
    outlasting: inOrder(outlasting),
    thisYears: {
      days,
      left: days - usedThisYear,
      ...(deficit > 0
        ? {
            deficit: `${balance.unit === "hours" ? hoursText(days + deficit) : days + deficit} less ${amountText(deficit, balance.unit)} over last year`,
          }
        : {}),
    },
  };
}

/** A Carried over row's date, and whether it warns. */
function carriedDateOf(
  { expiryDate, unused, expired }: CarriedUse,
  today: string,
  dateText: (iso: string) => string = dayMonthText,
  unit: DayUnit = "days",
): Pick<CarriedRow, "date" | "warn"> {
  if (expiryDate === null) return { date: "never expire", warn: false };
  const day = dateText(expiryDate);
  if (expired) {
    return {
      date:
        unused > 0
          ? `${amountText(unused, unit)} lapsed on ${day}`
          : `all used by ${day}`,
      warn: false,
    };
  }
  if (unused === 0) return { date: "all in use", warn: false };
  const toGo = dayNumber(expiryDate) - dayNumber(today) + 1;
  return {
    date:
      toGo <= 14 ? `use by ${day}, ${daysText(toGo)} to go` : `use by ${day}`,
    warn: true,
  };
}

/**
 * A Leave year's end as its card's row says it: when (`when`), what
 * carries over and lapses (`what`), a deficit in one sentence, and, for a
 * forecast, that it's as the Policy stands, beside the date carried days
 * would be usable to (`detail`). Once ended, what did, with no detail.
 */
export function yearEndText(
  yearEnd: YearEnd,
  unit: DayUnit = "days",
): {
  when: string;
  what: string;
  detail?: string;
} {
  const { ended, left, carried, lapse, deficitCarries, expiryDate, cutDown } =
    yearEnd;
  const stands = cutDown ? asCutDown : asPolicyStands;
  const inUnit = (amount: number) => amountText(amount, unit);
  const when = ended
    ? "When the year ended:"
    : `On ${dayMonthText(yearEnd.lastDay)}:`;
  if (left < 0) {
    const over = `${inUnit(-left)} over`;
    const what = ended
      ? deficitCarries
        ? `${over} carried into the next`
        : `${over} were written off`
      : deficitCarries
        ? `${over} will carry into next year`
        : `${over} will be written off`;
    return ended ? { when, what } : { when, what, detail: stands };
  }
  const kept = yearEnd.protected ?? 0;
  const passing = yearEnd.passing ?? 0;
  const parts = [
    ...(passing > 0
      ? [
          `${inUnit(passing)} carried ${ended ? "passed through" : "will pass through"}`,
        ]
      : []),
    ...(kept > 0
      ? [
          `${kept} Protected day${kept === 1 ? "" : "s"} ${ended ? "carried over" : "will carry over"}`,
        ]
      : []),
    // With two Tiers (ADR 0088), what each carries and its date.
    ...(carried > 0 && yearEnd.tiers
      ? yearEnd.tiers
          .filter((tier) => tier.carried > 0)
          .map(
            (tier) =>
              `${inUnit(tier.carried)} ${ended ? "carried over" : "will carry over"} ${tier.expiryDate === null ? "for good" : `to ${shortDayText(tier.expiryDate)}`}`,
          )
      : carried > 0
        ? [`${inUnit(carried)} ${ended ? "carried over" : "will carry over"}`]
        : kept > 0 || passing > 0
          ? []
          : [`nothing ${ended ? "carried over" : "will carry over"}`]),
    ...(lapse > 0
      ? [`${inUnit(lapse)} ${ended ? "lapsed" : "will lapse"}`]
      : []),
  ];
  const what = parts.join(" · ");
  if (ended) return { when, what };
  return {
    when,
    what,
    detail:
      carried <= 0 || yearEnd.tiers
        ? stands
        : expiryDate === null
          ? `never expiring, ${stands}`
          : cutDown
            ? `${allThatsLeft(lapse)}, usable to ${shortDayText(expiryDate)}, ${stands}`
            : `usable to ${dayMonthText(expiryDate)}, ${stands}`,
  };
}

/** What a forecast says it is. */
const asPolicyStands = "as the Policy stands";

/** What a cut-down year's does, whatever its Policy says (ADR 0106). */
const asCutDown = "as this Leave year was cut down";

/**
 * What of a cut-down year carries over: all that's left, or of its own days
 * alone where some carried into it, `lapse`, lapse by its end.
 */
export const allThatsLeft = (lapse: number) =>
  lapse > 0 ? "all that’s left of its own" : "all that’s left";

/**
 * What a cut-down Leave year counts from (ADR 0106), as its shares say it,
 * before the day itself.
 */
export const lastEndedText = "the day after the last Leave year that had ended";

/**
 * Why a Leave year's first day, `start`, isn't its Policy's, for one cut
 * down, to the Worker or `forApprover`. What moved it isn't kept, a changed
 * Policy or another Country or Account, so it says only what's true of all.
 */
export const cutDownYearText = (start: string, forApprover: boolean) =>
  `When the start of ${forApprover ? "their" : "your"} Leave year moved, this Leave year was cut down to start the day after the last one that had ended, ${shortDayText(start)}. That leaves part of the Allowance.`;

/**
 * Why pro-rating brought an Allowance to `days`, in a sentence: by
 * Working pattern, each period's ratio from its date, or by the Start date
 * (or, `waited`, the end of a first-variant Waiting period, or in a
 * cut-down year the last one's) and Leaving date alone.
 */
export function proRatedText(
  { from, to, cutDown, days: of_, of, periods }: ProRating,
  days: number,
  unit: DayUnit = "days",
  /** Whether `from` is the first day after a Waiting period, not the Start date. */
  waited = false,
) {
  const starts = waited
    ? "the day after the Waiting period"
    : cutDown
      ? lastEndedText
      : "the Start date";
  if (periods && periods.length > 0) {
    const rates = periods.map(
      (period, index) =>
        `${Math.round(period.ratio * 100)}% from ${
          index === 0 && from !== undefined
            ? `${starts}, ${shortDayText(from)}`
            : shortDayText(period.from)
        }`,
    );
    const listed =
      rates.length === 1
        ? rates[0]!
        : `${rates.slice(0, -1).join(", ")} and ${rates.at(-1)!}`;
    const leaving =
      to === undefined ? "" : ` to the Leaving date, ${shortDayText(to)}`;
    return `Pro-rated by Working pattern against the Full-time week, at ${listed}${leaving}, it comes to ${amountText(days, unit)}, rounded up once to the nearest ${unit === "hours" ? "minute" : "half day"}.`;
  }
  const start = from && `${starts}, ${shortDayText(from)}`;
  const leaving = to && `the Leaving date, ${shortDayText(to)}`;
  if (of_ === 0) {
    return start
      ? `${starts.charAt(0).toUpperCase()}${starts.slice(1)}, ${shortDayText(from!)}, is after this Leave year, so there’s none of it.`
      : `The Leaving date, ${shortDayText(to!)}, is before this Leave year, so there’s none of it.`;
  }
  const cause = [start, leaving].filter(Boolean).join(", and ");
  const leaves = start && leaving ? "leave" : "leaves";
  return `${cause[0]!.toUpperCase()}${cause.slice(1)}, ${leaves} ${of_} of the Leave year’s ${of} days, so it’s pro-rated to ${amountText(days, unit)}, rounded up to the nearest ${unit === "hours" ? "minute" : "half day"}.`;
}

/**
 * What a request leaves of a Type's Balances (`leavesOf`), in sentences, a
 * Leave year at a time, and a warning for each it takes more of than is
 * left. A warning, never a refusal. Where a Leave year's Allowance rests on
 * a Step still to come, a sentence says so (`stepToComeText`), and one with
 * nothing in it says only from when there is (`noneUntilText`), to the
 * Worker or `forApprover`.
 */
export function leavesText(
  typeName: string,
  leaves: readonly Leaves[],
  { forApprover = false }: { forApprover?: boolean } = {},
) {
  return {
    leaves: leaves.flatMap((entry) => {
      const { noneYet, unit = "days" } = entry;
      if (noneYet) return [noneUntilText(typeName, noneYet, unit, forApprover)];
      return [
        ...(entry.pots
          ? potsText(entry.pots, entry.bounds, unit)
          : [
              `${
                entry.left < 0
                  ? `Leaves ${typeName} ${amountText(-entry.left, unit)} over`
                  : `Leaves ${amountText(entry.left, unit)} of ${typeName}`
              }${inYearText(entry)}.`,
            ]),
        ...stepToComeText(entry, leaves),
      ];
    }),
    warnings: [
      ...beforeEarnedText(typeName, leaves),
      ...leaves.flatMap(({ pots, unit = "days" }) =>
        pots ? lapsingText(pots, unit) : [],
      ),
      ...moreThanLeftText(typeName, leaves),
    ],
  };
}

/** A Leave year's row in the Time off form's table, in words. */
export interface LeavesRow {
  /** Its dates. */
  leaveYear: string;
  /** What's left of it before the request. */
  has: string;
  /** The Step still to come its Allowance rests on: "5 years on 1 Jul 2027". */
  stepToCome?: string;
  takes: string;
  /** What's left of it with the request, or how far over. */
  leaves: string;
  over: boolean;
}

/**
 * What a request across Leave years leaves of each (`leavesOf`), as the Time
 * off form's table has it: a row for each, and the sentences of `leavesText`
 * no row holds, to say `beneath` it. Its warnings stay `leavesText`'s.
 */
export function leavesTableOf(
  typeName: string,
  leaves: readonly Leaves[],
  { forApprover = false }: { forApprover?: boolean } = {},
): { rows: LeavesRow[]; beneath: string[] } {
  return {
    rows: leaves.map(
      ({ bounds, days, left, stepToCome, noneYet, unit = "days" }) => {
        const amount = (figure: number) =>
          figure < 0
            ? `${amountText(-figure, unit)} over`
            : amountText(figure, unit);
        const before = left + days;
        return {
          leaveYear: leaveYearDatesText(bounds),
          has: noneYet && before === 0 ? "None yet" : amount(before),
          ...(stepToCome && {
            stepToCome: `${serviceText(stepToCome.months)} on ${shortDayText(stepToCome.reachedOn)}`,
          }),
          takes: amount(days),
          leaves: amount(left),
          over: left < 0,
        };
      },
    ),
    beneath: leaves.flatMap(({ noneYet, pots, bounds, unit = "days" }) =>
      noneYet
        ? [noneUntilText(typeName, noneYet, unit, forApprover)]
        : pots
          ? potsText(pots, bounds, unit)
          : [],
    ),
  };
}

/**
 * What `entry`'s Leave year has throughout, where that rests on a Step
 * still to come (ADR 0105), naming the year when `leaves` cross one: "That
 * Leave year has 30 days throughout, for the 5 years’ service reached on 1
 * Jul 2027." Of a year with only a part of it, that it's before pro-rating.
 */
function stepToComeText(
  { stepToCome, bounds, unit = "days" }: Leaves,
  leaves: readonly Leaves[],
) {
  if (!stepToCome) return [];
  const { allowance, months, reachedOn, proRated } = stepToCome;
  const year =
    leaves.length > 1
      ? `The Leave year to ${shortDayText(bounds.end)}`
      : "That Leave year";
  return [
    `${year} has ${amountText(allowance, unit)} throughout${proRated ? ", before pro-rating" : ""}, for the ${serviceOfText(months)} reached on ${shortDayText(reachedOn)}.`,
  ];
}

/** Names a Leave year by its last day. */
const inYearText = ({ bounds }: Pick<Leaves, "bounds">) =>
  ` in the Leave year to ${shortDayText(bounds.end)}`;

/** Names `entry`'s Leave year when `leaves` cross one; nothing otherwise. */
const whichYearText = (entry: Leaves, leaves: readonly Leaves[]) =>
  leaves.length > 1 ? inYearText(entry) : "";

/** A warning for each Leave year a request has days in before they're earned. */
export const beforeEarnedText = (typeName: string, leaves: readonly Leaves[]) =>
  leaves.flatMap(({ beforeEarned, unit = "days" }) =>
    beforeEarned
      ? [
          `That’s ${amountText(beforeEarned.more, unit)} more ${typeName} than will have been earned by ${dayMonthText(beforeEarned.on)}.`,
        ]
      : [],
  );

/** A warning for each Leave year a request takes more of than is left. */
export const moreThanLeftText = (typeName: string, leaves: readonly Leaves[]) =>
  leaves
    .filter(({ more }) => more > 0)
    .map(
      (entry) =>
        `That’s ${amountText(entry.more, entry.unit ?? "days")} more ${typeName} than is left${whichYearText(entry, leaves)}.`,
    );

/**
 * What's left of each Leave year's Balance without a request and with it:
 * "Left: 22 days → 8 days over".
 */
export const beforeAndAfterText = (leaves: readonly Leaves[]) =>
  leaves.map(
    (entry) =>
      `Left${whichYearText(entry, leaves)}: ${fromToAmounts(entry.left + entry.days, entry.left, entry.unit ?? "days")}`,
  );

/** An amount of a pot: a bare number of days, or in hours, "1h 30m". */
const potAmountText = (amount: number, unit: DayUnit) =>
  unit === "hours" ? hoursText(amount) : String(shownDays(amount));

/** A pot's from and to: "3 → 1 left", "2 → 1 over", "5h → 0h left". */
const fromToText = ({ from, to }: Pot, unit: DayUnit) =>
  `${potAmountText(from, unit)} → ${potAmountText(Math.abs(to), unit)} ${to < 0 ? "over" : "left"}`;

/**
 * Where a pot of carried days comes from: "carried over", "protected by
 * Sickness"; given its Leave year, "carried from the year to 14 Jul 2027",
 * "protected by Sickness, from 2027".
 */
const sourceText = ({ protectedBy, leftIn }: CarriedPot) =>
  protectedBy === undefined
    ? leftIn
      ? `carried from ${carriedYearText(leftIn)}`
      : "carried over"
    : `protected by ${protectedBy}${leftIn ? `, from ${carriedYearText(leftIn)}` : ""}`;

/** What a request takes of a pot, after how much: "from carried over", "carried from 2026". */
const takenFromText = (pot: CarriedPot) =>
  pot.leftIn && pot.protectedBy === undefined
    ? sourceText(pot)
    : `from ${sourceText(pot)}`;

/**
 * Each pot a request takes from, a line each, in the order it takes them:
 * carried days first, the year given of a date past the Leave year `bounds`,
 * which the first line names.
 */
const potsText = (
  { carried, thisYears, outlasting = [] }: Pots,
  bounds: LeaveYearBounds,
  unit: DayUnit,
) => {
  const potText = (pot: CarriedPot) =>
    `${potAmountText(pot.days, unit)} ${takenFromText(pot)} (${
      pot.expiryDate === null
        ? pot.protectedBy === undefined
          ? "never expire"
          : "kept for good"
        : `use by ${pot.expiryDate > bounds.end ? shortDayText(pot.expiryDate) : dayMonthText(pot.expiryDate)}`
    }): ${fromToText(pot, unit)}`;
  const [first, ...rest] = [
    ...carried.map(potText),
    `${potAmountText(thisYears.days, unit)} from this year’s: ${fromToText(thisYears, unit)}`,
    ...outlasting.map(potText),
  ];
  return [
    `In the Leave year to ${shortDayText(bounds.end)}: ${first!}`,
    ...rest,
  ];
};

/**
 * A warning for each pot of carried days that will still lapse with the
 * request, saying where it has days after the expiry date that those
 * can't come from carried over.
 */
const lapsingText = ({ carried }: Pots, unit: DayUnit) =>
  carried.flatMap((pot) => {
    const { expiryDate, to, afterExpiry, protectedBy } = pot;
    if (expiryDate === null || to <= 0) return [];
    const source = sourceText(pot);
    return [
      `${afterExpiry ? `Days after ${dayMonthText(expiryDate)} can’t come from ${protectedBy === undefined ? source : `those ${source}`}: ` : ""}${amountText(to, unit)} ${source} will lapse after ${shortDayText(expiryDate)}.`,
    ];
  });
