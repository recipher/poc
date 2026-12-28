/**
 * Entitlements and Balances (ADR 0069): worked out when read from the
 * Worker's Effective Policy as it stands today, their Start date and their
 * counted days of Standing Time off, for any Leave year. Nothing here is
 * stored but the Carry-overs they add, and a closed Leave year's Allowance
 * its Carry-over holds (ADR 0073). Pure and client-safe; today is always
 * an argument.
 */
import {
  countedFrom,
  type LateStart,
  monthlyAccrualOf,
  type Paused,
  type PausingTimeOff,
  type Share,
  waitingPeriodYoursFrom,
} from "./accrual.ts";
import {
  amountIn,
  type AmountUnit,
  amountsAlike,
  type AverageDayOn,
  averageWorkingDays,
} from "./average-working-day.ts";
import {
  type CarriedUse,
  type CarryOver,
  carryOverIn,
  makesCarryOver,
  forecastOf,
  forecastsFrom,
  partsTotalOfCarryOver,
  type ProtectedAtEnd,
  ruleEnding,
  type YearEnd,
  yearEndedOf,
} from "./carry-overs.ts";
import { type DayCount, dayCountField, dayCountOf } from "./day-counts.ts";
import { addDays, dayNumber } from "./days.ts";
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
  unitOfYear,
  type Accrual,
  byCounting,
  byUnit,
  type CarryOverRule,
  countsEveryDay,
  type FullTimeWeek,
  givesWholeFirstYear,
  isScaledUp,
  type LeaveYearUnit,
  partsOfOne,
  roundedUpIn,
  shownIn,
  type Type,
  type TypeSettings,
  type WaitingPeriod,
  waitingPeriodIn,
  type WaitingPeriodVariant,
  withCaps,
} from "./policies.ts";
import {
  periodsBackTo,
  periodsOf,
  type ProRateBy,
  proRatedAmount,
  type ProRatedPeriod,
  ratioOver,
} from "./pro-rating.ts";
import { coveredIn, yearUsesOf } from "./protected-days.ts";
import {
  allowanceBySteps,
  lastStepTold,
  type ReachedStep,
  type ServiceBehind,
  serviceBehind,
  type Steps,
} from "./steps.ts";
import { dayInUnit } from "./units.ts";
import { standardDayMinutes, type WorkingCalendar } from "./working-days.ts";
import type { WorkingPattern } from "./working-patterns.ts";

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
  /** The day it runs from, when the Leave year starts late, and why. */
  from?: LateStart;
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
  unit?: LeaveYearUnit;
  /** The Day count it was made by, in calendar days: every day where missing. */
  dayCount?: DayCount;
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
 * `adjustment` in `counts`' unit, converted from the unit and Day count it was
 * made in at the average working day on the day it was made.
 */
export function adjustmentIn<T extends Adjustment>(
  adjustment: T,
  counts: AmountUnit,
  averageOn: AverageDayOn,
): T {
  const from = {
    unit: adjustment.unit ?? "days",
    dayCount: adjustment.dayCount,
  };
  if (amountsAlike(from, counts)) return adjustment;
  const { unit } = counts;
  const rest = { ...adjustment };
  delete rest.unit;
  delete rest.dayCount;
  return {
    ...rest,
    ...(unit !== "days" && { unit }),
    ...dayCountField(counts.dayCount),
    days: amountIn(
      adjustment.days,
      from,
      counts,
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
   * The Start date, where it falls in the Leave year and its Policy gives
   * joiners the whole of their first, so doesn't cut it.
   */
  wholeFrom?: string;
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
 *
 * Where the Policy gives joiners the whole first year (`wholeFirstYear`, a
 * closed one's its Carry-over's), the Start date doesn't cut the Allowance
 * down: the year counts from its first day, and only a Leaving date, a Waiting
 * period in which nothing is earned and a year cut down still cut it. Its
 * Floating Holidays are still only those while employed.
 *
 * `proRateBy` takes it above the Allowance only where the Policy scales it up
 * (`scalesUp`, a closed year's its Carry-over's).
 */
export function entitlementOf({
  allowance,
  steps,
  accrual,
  paused,
  closes = false,
  waitingPeriod,
  wholeFirstYear = false,
  scalesUp = false,
  bounds,
  cutFrom,
  employment,
  adjustments = [],
  carryOvers = [],
  use,
  held,
  unit = "days",
  dayCount,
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
  /** Whether a joiner has the whole Allowance in their first Leave year. */
  wholeFirstYear?: boolean;
  /** Whether more than full-time takes it above the Allowance. */
  scalesUp?: boolean | undefined;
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
  unit?: LeaveYearUnit;
  /** Which days it counts, in calendar days: every day where missing. */
  dayCount?: DayCount | undefined;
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
  const counts = { unit, dayCount };
  const made = adjustments
    .filter((adjustment) => anchoredIn(adjustment, bounds))
    .map((adjustment) => adjustmentIn(adjustment, counts, averageOn));
  const inUnit = carryOvers.map((carryOver) =>
    carryOverIn(carryOver, counts, averageOn),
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
  // By the days employed, a Waiting period that earns nothing left out.
  const counted = countedFrom(
    employment.startDate,
    waiting && waitedBy,
    { bounds, cutFrom: cut },
    closed ? closed.wholeFirstYear : wholeFirstYear,
  );
  const allowed = proRatedOf(
    yearAllowance,
    { bounds, whole },
    counted,
    employment.leavingDate,
    unit,
    proRateBy && {
      ...proRateBy,
      scalesUp: closed ? closed.scalesUp : scalesUp,
    },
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
    const from = allowed.proRated?.from?.day ?? bounds.start;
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
        const rounded = Math.max(0, roundedUpIn(unit, earned));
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
    ? closed.floatingHolidays === undefined
      ? undefined
      : amountIn(closed.floatingHolidays, "days", unit, averageOn(bounds.end))
    : held &&
      byUnit(unit, {
        days: () => floatingHolidaysCount(held, bounds, employment),
        hours: () =>
          floatingHolidaysMinutes(held, bounds, employment, standardDay),
        // They're Working days, never added to calendar days (ADR 0119).
        calendarDays: () => undefined,
      });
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
 * An Allowance pro-rated to the days of the Leave year `bounds` from the first
 * a Worker counts as employed (`countedFrom`) to their Leaving date, as
 * `entitlementOf` says, a share of the `whole` it was cut from, in `unit`,
 * and by Working pattern where `proRateBy` is given and a pattern is in force
 * in them: the Allowance × each period's ratio × its share of the year's
 * days, summed, rounded up once to a half day, in hours to a minute, or in
 * calendar days, which no pattern pro-rates, to a whole one. For a joiner
 * given the whole first year, the days before they started, on `wholeFrom`,
 * go by the pattern in force then.
 */
function proRatedOf(
  allowance: number,
  { bounds, whole }: { bounds: LeaveYearBounds; whole: LeaveYearBounds },
  { day, reason, wholeFrom }: ReturnType<typeof countedFrom>,
  leavingDate: string | null | undefined,
  unit: LeaveYearUnit,
  proRateBy?: ProRateBy,
): Entitlement {
  const given = wholeFrom === undefined ? {} : { wholeFrom };
  const from = reason && day > whole.start ? { day, reason } : undefined;
  const firstDay = from?.day ?? bounds.start;
  const to =
    leavingDate != null && leavingDate < bounds.end ? leavingDate : undefined;
  const periods =
    proRateBy && !countsEveryDay(unit)
      ? periodsBackTo(
          firstDay,
          periodsOf(wholeFrom ?? firstDay, to ?? bounds.end, proRateBy, unit),
        )
      : [];
  const patterned = periods.some(({ patternId }) => patternId !== null);
  if (from === undefined && to === undefined && !patterned) {
    return { allowance, days: allowance, ...given };
  }
  const of = dayNumber(whole.end) - dayNumber(whole.start) + 1;
  const days = Math.max(
    0,
    dayNumber(to ?? bounds.end) - dayNumber(firstDay) + 1,
  );
  const worked = patterned
    ? periods.reduce((total, period) => total + period.days * period.ratio, 0)
    : days;
  // Rounded up in half days (or minutes), whole numbers, so nothing else
  // is rounded. A hair under a whole part is taken as it, so a ratio's
  // float error never adds one.
  const parts = partsOfOne(unit);
  const rounded = Math.max(
    0,
    Math.ceil((allowance * parts * worked) / of - 1e-9),
  );
  return {
    allowance,
    days: rounded / parts,
    ...given,
    proRated: {
      ...(from !== undefined ? { from } : {}),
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
   * What its figures are in: days, calendar days, or in hours, minutes,
   * the counted days' minutes summed.
   */
  unit: LeaveYearUnit;
  /** The calendar year the Leave year starts in. */
  year: number;
  bounds: LeaveYearBounds;
  /** The twelve months its Leave year was cut down from, if it was (ADR 0106). */
  cutFrom?: CutFrom | undefined;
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
   * In a later Leave year, what of its `entitlement.service` is never told, as
   * it rests on a Step after the next as of today, and a Policy may change
   * those: only the `next` it gives, or its `allowance` too.
   */
  untold?: "nextStep" | "allowanceAndNextStep";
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
   * told (`Balance.untold`).
   */
  amountUntold?: true;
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
function noneYetOf({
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
  const lastTold =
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
    ...((service?.step?.months ?? 0) > lastTold && { amountUntold: true }),
  };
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
 * date `startDate` to the Leaving date `leavingDate`, if any, less the
 * Standing `days` falling in that Leave year, a day gone once it's before `today`. Each says what the year's end does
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
  daysAWeek,
  holidaysOn,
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
   * Policy pauses it by takes those days out of its year (ADR 0097), and
   * all of it Standing may protect a Type in calendar days, by its dates.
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
  /**
   * How many days a week they work without a pattern, their Working week's,
   * which Working days and calendar days convert by: the Full-time week's
   * where not given.
   */
  daysAWeek?: number;
  /**
   * Their Holidays by date, whatever else each day is, which Protected days
   * leave out where the Type's Day count does.
   */
  holidaysOn?: WorkingCalendar | undefined;
  fullTimeWeek?: FullTimeWeek;
}): Balance[] {
  const { year, bounds, cutFrom } = leaveYear;
  const averageOn = averageWorkingDays(
    patterns,
    standardDay,
    daysAWeek ?? fullTimeWeek?.days,
  );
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
    const closedBy = closing(
      carryOvers.filter(({ typeId }) => typeId === type.id),
      bounds,
    );
    const unit = unitOfYear(
      counting.unit ?? "days",
      closedBy && (closedBy.unit ?? "days"),
    );
    // A closed year's own Day count, as its Time off was counted by it.
    const dayCount = dayCountOf({
      unit,
      dayCount: (closedBy ?? counting).dayCount,
    });
    // Each day as its unit counts it.
    const counted = dayInUnit(unit);
    const own = days.filter(({ typeId }) => typeId === type.id).map(counted);
    const carried = carryOvers
      .filter(({ typeId }) => typeId === type.id)
      .map((carryOver) =>
        carryOverIn(carryOver, { unit, dayCount }, averageOn),
      );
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
        wholeFirstYear: givesWholeFirstYear(counting),
        scalesUp: isScaledUp(counting),
        bounds,
        cutFrom,
        employment: { startDate, leavingDate, serviceDate },
        adjustments: adjustments.filter(({ typeId }) => typeId === type.id),
        carryOvers: carried,
        use: { days: own, today },
        held: floatingInto?.typeId === type.id ? floatingInto.held : undefined,
        unit,
        dayCount,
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
    const lastTold =
      service && steps && leaveYears && (bounds.start > today || noneYet)
        ? lastStepTold({
            allowance: counting.allowance,
            steps,
            employment,
            yearHolding: yearHoldingIn(leaveYears),
            today,
          })
        : Infinity;
    const untold =
      (service?.step?.months ?? 0) > lastTold
        ? ("allowanceAndNextStep" as const)
        : (service?.next?.months ?? 0) > lastTold
          ? ("nextStep" as const)
          : undefined;
    const stepToCome =
      service?.step &&
      service.step.reachedOn > today &&
      untold !== "allowanceAndNextStep"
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
    const waitingPeriodHolds =
      entitlement.waitingPeriod !== undefined &&
      !entitlement.waitingPeriod.cutShortBy &&
      !ended &&
      today <= (entitlement.proRated?.to ?? bounds.end);
    const yearEnd = ended
      ? yearEndedOf(ended)
      : today >= forecastsFrom(bounds) &&
          today <= bounds.end &&
          makesCarryOver(
            { startDate, leavingDate: leavingDate ?? null },
            type.id,
            bounds,
            adjustments,
          )
        ? forecastOf(
            left,
            proRatedRule(rule, entitlement, unit),
            { bounds, cutFrom },
            protectedAtEndOf(
              entitlement,
              { bounds, cutFrom },
              coveredIn({ unit, dayCount }, rule, bounds, today, {
                days: [...days, ...protectingDays].map(counted),
                pieces: pausing,
                calendar: holidaysOn,
              }),
            ),
          )
        : undefined;
    return [
      {
        type: { id: type.id, name: type.name, family: type.family },
        unit,
        year,
        bounds,
        cutFrom,
        entitlement,
        ...((entitlement.shares || waitingPeriodHolds) && {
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
        ...(untold && { untold }),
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
  unit: LeaveYearUnit,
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
 * What the Protected days of an Entitlement in the Leave year `bounds`
 * come to at its end, as Standing Time off uses them: the unused days of
 * parts that lapse by then and haven't yet, and of those that outlast it,
 * with the days its protecting Types `covered` in it, and the
 * unused days carried by the ordinary rule that outlast it, those kept for
 * good among them only out of a cut-down year (`cutFrom`), as `passingOf`
 * has it. A cut-down year's Tiers cap nothing, so those carried by the
 * ordinary rule that lapse by its end are counted among what does. None
 * without any.
 */
function protectedAtEndOf(
  { carryOvers = [], uses, partUses }: Entitlement,
  { bounds, cutFrom }: Pick<WorkerLeaveYear, "bounds" | "cutFrom">,
  covered = 0,
): ProtectedAtEnd | undefined {
  // Days carried by the ordinary rule: those that outlast the year pass
  // through (ADR 0088), and out of a cut-down one the rest lapse uncapped.
  let carried = 0;
  let lapsing = 0;
  carryOvers.forEach(({ days }, index) => {
    const use = uses?.[index];
    if (days <= 0 || !use || use.expired) return;
    const { expiryDate, unused } = use;
    if (expiryDate !== null && expiryDate > bounds.end) carried += unused;
    else if (!cutFrom) return;
    else if (expiryDate === null) carried += unused;
    else lapsing += unused;
  });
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

/**
 * How much more Standing Time off `days` holds up to and including `on`
 * than `balance` will have earned by then, as its unit says it: to two
 * places of a day, or to the minute; nothing or less when it's earned.
 */
export function moreThanEarned(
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
