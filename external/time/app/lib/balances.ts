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
import { adjustmentIn } from "./adjustment-units.ts";
import {
  amountIn,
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
  newlyProtectedOf,
  partsTotalOfCarryOver,
  ruleEnding,
  type YearEnd,
  yearEndedOf,
} from "./carry-overs.ts";
import { type DayCount, dayCountField, dayCountOf } from "./day-counts.ts";
import { addDays } from "./days.ts";
import {
  floatingHolidaysCount,
  floatingHolidaysMinutes,
  type FloatingInto,
  type HeldHolidays,
} from "./floating-holidays.ts";
import { expectedCarryOver, yearAhead } from "./expected-carry-over.ts";
import {
  type EarnedForNextYear,
  earnedSoFar,
  type EarnedSoFar,
  keptForNextYear,
} from "./for-next-year.ts";
import type { NthLeaveYear } from "./leave-year-setting.ts";
import {
  type CutFrom,
  type LeaveYearBounds,
  reachesLeaveYear,
  type WorkerLeaveYear,
  type WorkerLeaveYears,
  yearHoldingIn,
} from "./leave-year.ts";
import {
  unitOfYear,
  type Accrual,
  byCounting,
  type CarryOverRule,
  type FirstYearByMonth,
  type FullTimeWeek,
  givesFirstYearByMonth,
  givesWholeFirstYear,
  givesWholeLastYearFrom,
  isScaledUp,
  isTakenNextYear,
  type LeaveYearUnit,
  shownIn,
  type Type,
  type TypeSettings,
  type WaitingPeriod,
  waitingPeriodIn,
  type WaitingPeriodVariant,
} from "./policies.ts";
import { type NoneYet, noneYetOf } from "./none-yet.ts";
import { leavingIn, proRatedOf } from "./pro-rated-allowance.ts";
import { proRatedRule } from "./pro-rated-rule.ts";
import type { ProRateBy, ProRatedPeriod } from "./pro-rating.ts";
import {
  coveredIn,
  lapsingProtectedOf,
  protectedAtEndOf,
  withLapsingProtected,
  yearUsesOf,
} from "./protected-days.ts";
import {
  allowanceBySteps,
  lastStepTold,
  type ReachedStep,
  type ServiceBehind,
  serviceBehind,
  type Steps,
} from "./steps.ts";
import { byUnit, roundedUpIn } from "./unit-facts.ts";
import { dayInUnit } from "./units.ts";
import { standardDayMinutes, type WorkingCalendar } from "./working-days.ts";
import type { WorkingPattern } from "./working-patterns.ts";
import {
  type CountedAddition,
  type WorkerYearlyAdditions,
  yearlyAdditionsIn,
  yearlyTotalOf,
} from "./yearly-additions.ts";

export interface Employment {
  startDate: string;
  leavingDate?: string | null;
  /**
   * The day their Length of service counts from, where that's before the
   * Start date: only Steps read it (ADR 0105).
   */
  serviceDate?: string | null;
}

export interface ProRating {
  from?: LateStart;
  to?: string;
  days: number;
  of: number;
  periods?: ProRatedPeriod[];
  ratio?: number;
  /**
   * In a joiner's first Leave year, what they have for each full month in place
   * of the Allowance's share, and how many there are. The days still say what
   * share a Carry-over's caps and any Yearly additions (`cutsAdditions`) are cut to.
   */
  byMonth?: FirstYearByMonth & { months: number; cutsAdditions: boolean };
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
  unit?: LeaveYearUnit;
  dayCount?: DayCount;
  /** Its amount in `unit`: signed days, or in hours, minutes. */
  days: number;
  reason: string;
  leaveYearStart: string;
  madeAt: string;
  madeBy: { name: string };
}

export interface Entitlement {
  /** The Policy's, without the `yearlyAdditions` it's cut down with. */
  allowance: number;
  days: number;
  /**
   * The Yearly additions that join the Allowance in the Leave year (ADR 0124),
   * whole, in `days`' unit: what cuts the Allowance cuts them with it.
   */
  yearlyAdditions?: readonly CountedAddition[];
  /**
   * The Length of service behind `allowance`, in `days`' unit, and in an
   * open Leave year the next Step (ADR 0105): only where asked for and its
   * Type has Steps, or a closed year's Carry-over stored some.
   */
  service?: ServiceBehind;
  shares?: Share[];
  leavingDate?: string;
  /**
   * What the year earns to be taken only from the next (ADR 0125), not in
   * `days`: none where it can be taken as it's earned, or once the Leaving date
   * has made it part of `days`.
   */
  forNextYear?: EarnedForNextYear;
  paused?: Paused & { roundedUp?: number };
  /**
   * A Waiting period that reaches into the Leave year (ADR 0097): the day
   * it ends, when what it waited for becomes the Worker's, its variant,
   * and whether a Leaving date before then cuts it short, so that none of
   * the Allowance is.
   */
  waitingPeriod?: {
    yoursFrom: string;
    variant: WaitingPeriodVariant;
    cutShortBy?: string;
  };
  proRated?: ProRating;
  wholeFrom?: string;
  /** The Leaving date in the Leave year, where it doesn't cut the Allowance. */
  wholeTo?: string;
  /**
   * The Floating Holidays added beside the Allowance (ADR 0078), counted
   * exactly, only where the Worker's Holidays float into its Type.
   */
  floatingHolidays?: number;
  adjustments?: Adjustment[];
  carryOvers?: CarryOver[];
  uses?: CarriedUse[];
  partUses?: CarriedUse[][];
  lapse?: number;
  /**
   * What protecting Time off covered in the Leave year, so the most its end may
   * keep of the days carried in that lapse with it (ADR 0125): none where it
   * covered nothing, or keeps the year's own instead.
   */
  covered?: number;
}

const anchoredIn = (
  { leaveYearStart }: Pick<Adjustment, "leaveYearStart">,
  bounds: LeaveYearBounds,
) => leaveYearStart >= bounds.start && leaveYearStart <= bounds.end;

const carriedInto = ({ anchor }: CarryOver, bounds: LeaveYearBounds) =>
  anchor >= bounds.start && anchor <= bounds.end;

const closing = (carryOvers: readonly CarryOver[], bounds: LeaveYearBounds) =>
  carryOvers.find(
    ({ yearFirstDay, yearLastDay }) =>
      yearFirstDay === bounds.start && yearLastDay === bounds.end,
  );

const sumOf = (adjustments: readonly Pick<Adjustment, "days">[]) =>
  adjustments.reduce((total, { days }) => total + days, 0);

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
 * Where it gives them an amount for each full month instead
 * (`firstYearByMonth`, a closed year's its Carry-over's), that takes the place
 * of the Allowance's share in the year that holds the Start date, even its first
 * day. Yearly additions, not being the Allowance, are still cut to theirs.
 *
 * Where it gives leavers the whole last year from their `wholeLastYearFrom`
 * Leave year, a closed one's its Carry-over's, the Leaving date doesn't cut it
 * down in one from that on, of their `leaveYears`, without which only one from
 * the first is known. Whatever else cuts it still does, and the days after the
 * Leaving date go by the Working pattern in force on it.
 *
 * Where the Allowance can be taken only from the next Leave year
 * (`takenNextYear`, a closed one's its Carry-over's), it's kept apart, as
 * `forNextYear`, and out of `days` (ADR 0125): it's what a year that `closes`
 * passes on as Carry-over, and theirs on their Leaving date. Time off beyond
 * what's usable comes off it, after everything carried in.
 *
 * The Worker's `yearlyAdditions` of the Type that count in the year join the
 * Allowance its Steps give, before anything here cuts it (ADR 0124). A closed
 * year's are those its Carry-over stored.
 *
 * `proRateBy` takes it above the Allowance only where the Policy scales it up
 * (`scalesUp`, a closed year's its Carry-over's).
 */
export function entitlementOf({
  allowance,
  yearlyAdditions,
  steps,
  accrual,
  paused,
  closes = false,
  takenNextYear = false,
  waitingPeriod,
  wholeFirstYear = false,
  firstYearByMonth,
  wholeLastYearFrom,
  leaveYears,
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
  allowance: number;
  /** Required, so that no caller works out an Entitlement without them. */
  yearlyAdditions: WorkerYearlyAdditions;
  steps?: Steps | undefined;
  accrual?: Accrual | null;
  paused?: { by: readonly string[]; pieces: readonly PausingTimeOff[] };
  closes?: boolean;
  takenNextYear?: boolean;
  waitingPeriod?: WaitingPeriod | null;
  wholeFirstYear?: boolean;
  firstYearByMonth?: FirstYearByMonth | undefined;
  wholeLastYearFrom?: NthLeaveYear | undefined;
  leaveYears?: WorkerLeaveYears | undefined;
  scalesUp?: boolean | undefined;
  bounds: LeaveYearBounds;
  cutFrom?: CutFrom | undefined;
  employment: Employment;
  adjustments?: readonly Adjustment[];
  carryOvers?: readonly CarryOver[];
  use?: { days: readonly StandingDay[]; today: string };
  held?: HeldHolidays;
  /**
   * What the Allowance and days are in: in hours, minutes, pro-rating
   * rounding up to a whole minute, and each Floating Holiday its length on
   * the day, `standardDay` long without a Working pattern.
   */
  unit?: LeaveYearUnit;
  dayCount?: DayCount | undefined;
  standardDay?: number;
  proRateBy?: ProRateBy;
  averageOn?: AverageDayOn;
  yearHolding?: (day: string) => LeaveYearBounds;
}): Entitlement {
  const counts = { unit, dayCount };
  const made = adjustments
    .filter((adjustment) => anchoredIn(adjustment, bounds))
    .map((adjustment) =>
      adjustmentIn(adjustment, adjustment.madeAt, counts, averageOn),
    );
  const inUnit = carryOvers.map((carryOver) =>
    carryOverIn(carryOver, counts, averageOn),
  );
  const carried = inUnit.filter((carryOver) => carriedInto(carryOver, bounds));
  const closed = closing(inUnit, bounds);
  const cut = closed ? closed.cutFrom : cutFrom;
  const whole = cut ?? bounds;
  const waitedBy = closed ? closed.waitingPeriod : waitingPeriod;
  const waiting = waitingIn(waitedBy, employment, bounds);
  // The Policy's one Allowance for the year (ADR 0105).
  const policyAllowance =
    closed?.allowance ??
    allowanceBySteps({ allowance, steps, bounds, employment }).allowance;
  const additions = closed
    ? (closed.yearlyAdditions ?? [])
    : yearlyAdditionsIn(yearlyAdditions, bounds)
        .map((addition) =>
          adjustmentIn(addition, addition.amountSetAt, counts, averageOn),
        )
        .map(({ id, days, reason }) => ({ id, days, reason }));
  // With them, what pro-rating and Accrual take (ADR 0124).
  const yearAllowance = policyAllowance + yearlyTotalOf(additions);
  const counted = countedFrom(
    employment.startDate,
    waiting && waitedBy,
    { bounds, cutFrom: cut },
    closed ? closed.wholeFirstYear : wholeFirstYear,
  );
  const byMonth = closed ? closed.firstYearByMonth : firstYearByMonth;
  const startsIn =
    employment.startDate >= bounds.start && employment.startDate <= bounds.end;
  const leavingDate = leavingIn(bounds, employment);
  const wholeFor = closed ? closed.wholeLastYearFrom : wholeLastYearFrom;
  const allowed: Entitlement = {
    ...proRatedOf({
      allowance: yearAllowance,
      ...(startsIn &&
        byMonth && {
          byMonth: { ...byMonth, additions: yearlyTotalOf(additions) },
        }),
      bounds,
      whole,
      counted,
      leavingDate,
      givesWholeLastYear:
        leavingDate !== undefined &&
        leavingDate >= bounds.start &&
        !waiting?.cutShortBy &&
        wholeFor !== undefined &&
        (leaveYears
          ? reachesLeaveYear(leaveYears, bounds, wholeFor)
          : wholeFor === "first"),
      unit,
      proRateBy: proRateBy && {
        ...proRateBy,
        scalesUp: closed ? closed.scalesUp : scalesUp,
      },
    }),
    allowance: policyAllowance,
    ...(additions.length > 0 && { yearlyAdditions: additions }),
  };
  if (yearHolding) {
    // A closed year by the Steps its Carry-over stored, with no next: that's
    // for the year after, by whatever its own Policy says.
    const stepped = closed
      ? closed.steps && { allowance: policyAllowance, steps: closed.steps }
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
    (!use || use.today <= (leavingDate ?? bounds.end));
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
  const { given, takenLast } = (closed ? closed.takenNextYear : takenNextYear)
    ? keptForNextYear(allowed, {
        bounds,
        employment,
        closes,
        today: use?.today,
      })
    : { given: allowed, takenLast: 0 };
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
      ? given
      : {
          ...given,
          days: given.days + floatingHolidays,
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
            proRated.days -
            takenLast +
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

export interface StandingDay {
  typeId: string;
  state: "requested" | "approved" | "recorded";
  date: string;
  amount: number;
  /** Its minutes, its length or half of it, which a Balance in hours sums. */
  minutes: number;
}

export interface Balance {
  type: Pick<Type, "id" | "name" | "family">;
  /**
   * What its figures are in: days, calendar days, or in hours, minutes,
   * the counted days' minutes summed.
   */
  unit: LeaveYearUnit;
  dayCount?: DayCount;
  year: number;
  bounds: LeaveYearBounds;
  /** The twelve months its Leave year was cut down from, if it was (ADR 0106). */
  cutFrom?: CutFrom | undefined;
  entitlement: Entitlement;
  standing?: { date: string; amount: number }[];
  taken: number;
  booked: number;
  awaiting: number;
  left: number;
  yearEnd?: YearEnd;
  stepToCome?: ReachedStep;
  forNextYear?: EarnedSoFar;
  /**
   * In a later Leave year, what of its `entitlement.service` is never told, as
   * it rests on a Step after the next as of today, and a Policy may change
   * those: only the `next` it gives, or its `allowance` too.
   */
  untold?: "nextStep" | "allowanceAndNextStep";
  noneYet?: NoneYet;
  /**
   * Of a Leave year after the next, where what the one before earns can be
   * taken only from it (ADR 0125): that one's first day, before which nobody
   * can know what this one will have. Never beside `noneYet`.
   */
  notKnownUntil?: string;
}

export function earnedBy({ entitlement, bounds }: Balance, day: string) {
  // Nothing, carried days included, is the Worker's in a Waiting period.
  const { waitingPeriod } = entitlement;
  if (waitingPeriod && day < waitingPeriod.yoursFrom) return 0;
  const { forNextYear } = entitlement;
  if (forNextYear) {
    // On their Leaving date, it's theirs; the next Leave year has the rest.
    return (
      entitlement.days + (day >= forNextYear.usableFrom ? forNextYear.days : 0)
    );
  }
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
  yearlyAdditions,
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
  leaveYears?: WorkerLeaveYears;
  types: readonly {
    type: Pick<Type, "id" | "name" | "family">;
    settings: TypeSettings;
  }[];
  startDate: string;
  leavingDate?: string | null;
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
  closes?: boolean;
  today: string;
  /** Of every Type, with the Country they're in: required, as in `entitlementOf`. */
  yearlyAdditions: WorkerYearlyAdditions;
  adjustments?: readonly Adjustment[];
  carryOvers?: readonly CarryOver[];
  floatingInto?: FloatingInto;
  /**
   * Their Standard day, in minutes: how long a Floating Holiday is, in a
   * Type counted in hours.
   */
  standardDay?: number;
  patterns?: readonly WorkingPattern[];
  daysAWeek?: number;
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
    const counted = dayInUnit(unit);
    const own = days.filter(({ typeId }) => typeId === type.id).map(counted);
    const carried = carryOvers
      .filter(({ typeId }) => typeId === type.id)
      .map((carryOver) =>
        carryOverIn(carryOver, { unit, dayCount }, averageOn),
      );
    const coveredBy = (rule: CarryOverRule, bounds: LeaveYearBounds) =>
      coveredIn({ unit, dayCount }, rule, bounds, today, {
        days: [...days, ...protectingDays].map(counted),
        pieces: pausing,
        calendar: holidaysOn,
      });
    const entitlementIn = (
      { bounds, cutFrom }: WorkerLeaveYear,
      as = { closes, today, carryOvers: carried },
    ) =>
      entitlementOf({
        allowance: counting.allowance,
        yearlyAdditions: {
          ...yearlyAdditions,
          made: yearlyAdditions.made.filter(({ typeId }) => typeId === type.id),
        },
        steps: counting.steps,
        accrual: counting.accrual ?? null,
        // Given whatever the Policy says, as a closed year reads its
        // Carry-over's list.
        ...(pausing.length > 0 && {
          paused: { by: counting.pausedBy ?? [], pieces: pausing },
        }),
        closes: as.closes,
        takenNextYear: isTakenNextYear(counting),
        waitingPeriod: waitingPeriodIn(counting.waitingPeriod),
        wholeFirstYear: givesWholeFirstYear(counting),
        firstYearByMonth: givesFirstYearByMonth(counting),
        wholeLastYearFrom: givesWholeLastYearFrom(counting),
        leaveYears,
        scalesUp: isScaledUp(counting),
        bounds,
        cutFrom,
        employment: { startDate, leavingDate, serviceDate },
        adjustments: adjustments.filter(({ typeId }) => typeId === type.id),
        carryOvers: as.carryOvers,
        use: { days: own, today: as.today },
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
    const employment = { startDate, leavingDate, serviceDate };
    const ahead =
      leaveYears && isTakenNextYear(counting)
        ? yearAhead(leaveYears, bounds, today)
        : undefined;
    const from = ahead && "from" in ahead ? ahead.from : undefined;
    const expected =
      from && !closing(carried, from.bounds)
        ? expectedCarryOver({
            typeId: type.id,
            types,
            from,
            rule: counting.carryOver,
            // As the day after it ends, when its Carry-over is made.
            closing: entitlementIn(from, {
              closes: true,
              today: bounds.start,
              carryOvers: carried,
            }),
            days: own,
            counts: { unit, dayCount },
            covered: (rule) => coveredBy(rule, from.bounds),
            employment,
            adjustments,
          })
        : undefined;
    const beforeProtected = expected
      ? entitlementIn(leaveYear, {
          closes,
          today,
          carryOvers: [...carried, expected],
        })
      : entitlementIn(leaveYear);
    const rule = ruleEnding(counting.carryOver, cutFrom);
    const ended = closing(carried, bounds);
    const takenNextYear = closedBy
      ? closedBy.takenNextYear === true
      : isTakenNextYear(counting);
    const carriesOver = makesCarryOver(
      employment,
      type.id,
      bounds,
      adjustments,
    );
    // Not as it `closes`, when what fixes its Carry-over says what's kept.
    const entitlement =
      takenNextYear && !closes && carriesOver
        ? withLapsingProtected(
            beforeProtected,
            bounds,
            ended ? newlyProtectedOf(ended) : coveredBy(rule, bounds),
          )
        : beforeProtected;
    const knownFrom =
      ahead && "knownFrom" in ahead ? ahead.knownFrom : undefined;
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
        notKnown: knownFrom !== undefined,
      });
    // Known where they have none yet, as they start in it or after it.
    const notKnownUntil = noneYet ? undefined : knownFrom;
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
    const { forNextYear } = entitlement;
    // An upfront Type's Waiting period that has ended still holds the
    // Time off within it to what was earned, in an open year it's employed
    // in (ADR 0097).
    const waitingPeriodHolds =
      ((entitlement.waitingPeriod !== undefined &&
        !entitlement.waitingPeriod.cutShortBy) ||
        forNextYear !== undefined) &&
      !ended &&
      today <= (leavingIn(bounds, employment) ?? bounds.end);
    const yearEnd = ended
      ? yearEndedOf(ended)
      : today >= forecastsFrom(bounds) && today <= bounds.end && carriesOver
        ? forecastOf(
            left + (forNextYear?.days ?? 0),
            proRatedRule(rule, entitlement, unit),
            { bounds, cutFrom },
            protectedAtEndOf(
              entitlement,
              { bounds, cutFrom },
              takenNextYear,
              takenNextYear
                ? lapsingProtectedOf(entitlement)
                : coveredBy(rule, bounds),
            ),
          )
        : undefined;
    return [
      {
        type: { id: type.id, name: type.name, family: type.family },
        unit,
        ...dayCountField(dayCount),
        year,
        bounds,
        cutFrom,
        entitlement,
        ...((entitlement.shares || waitingPeriodHolds) &&
          !notKnownUntil && {
            standing: own
              .filter(({ date }) => date >= bounds.start && date <= bounds.end)
              .map(({ date, amount }) => ({ date, amount })),
          }),
        taken,
        booked,
        awaiting,
        left,
        ...(forNextYear && {
          forNextYear: earnedSoFar(forNextYear, { left, today }),
        }),
        ...(yearEnd && yearEnd.left !== 0 ? { yearEnd } : {}),
        ...(stepToCome && { stepToCome }),
        ...(untold && { untold }),
        ...(noneYet && { noneYet }),
        ...(notKnownUntil && { notKnownUntil }),
      },
    ];
  });
}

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
 * What a Yearly addition is part of (ADR 0124): the Entitlement, or what the
 * Leave year earns for the next (ADR 0125).
 */
export const yearlyJoins = ({ days, forNextYear }: Entitlement) =>
  forNextYear ? forNextYear.days : days;

/** What the Allowance came to, before what paused Accrual took off it. */
export const proRatedDaysOf = ({
  days,
  paused,
  floatingHolidays = 0,
  adjustments = [],
  carryOvers = [],
  lapse = 0,
  forNextYear,
}: Entitlement) =>
  days +
  (forNextYear?.days ?? 0) -
  floatingHolidays -
  sumOf(adjustments) -
  sumOf(carryOvers) -
  carriedProtectedOf(carryOvers) +
  lapse +
  (paused?.cut ?? 0) -
  (paused?.roundedUp ?? 0);
