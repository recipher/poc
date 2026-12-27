/**
 * A Worker's Entitlements as Policies shows them (ADR 0069): for each Type
 * that counts against one in their Effective Policy, what it comes to in
 * the Leave year today falls in and the next, Adjustments and Carry-overs
 * included. Nothing stored but the Carry-overs; pure and client-safe;
 * today is always an argument.
 */
import type { PausingTimeOff } from "./accrual.ts";
import {
  type Adjustment,
  type Entitlement,
  entitlementOf,
  type NoneYet,
  noneYetOf,
  coveredOf,
  protectedAtEndOf,
  proRatedRule,
  type StandingDay,
} from "./balances.ts";
import {
  type CarryOver,
  employedPast,
  forecastOf,
  forecastsFrom,
  ruleEnding,
  type YearEnd,
} from "./carry-overs.ts";
import { noCarryOverText } from "./carry-overs-explained.ts";
import {
  effectivePolicy,
  type PolicyLayer,
  proRateByOf,
} from "./effective-policy.ts";
import { floatingOf, type HeldHolidays } from "./floating-holidays.ts";
import {
  leaveYearAfter,
  type LeaveYearBounds,
  leaveYearHolding,
  leaveYearsOf,
  type WorkerLeaveYear,
  yearHoldingIn,
} from "./leave-year.ts";
import { averageWorkingDays } from "./average-working-day.ts";
import {
  byCounting,
  type CarryOverRule,
  type DayUnit,
  type Type,
  waitingPeriodIn,
} from "./policies.ts";
import type { WorkingPattern } from "./working-patterns.ts";
import { dayInUnit } from "./units.ts";

/** One Type's Entitlement, this Leave year and the next. */
export interface TypeEntitlement {
  type: Pick<Type, "id" | "name">;
  /**
   * What its figures are in, the Type's unit: days, or in hours, minutes.
   * Adjustments and Carry-overs in the other are converted into it.
   */
  unit: DayUnit;
  /** In the Leave year today falls in. */
  current: Entitlement;
  /** What's to come and when, where that gives nothing (`noneYetOf`). */
  noneYet?: NoneYet;
  /** In the Leave year after it. */
  next: Entitlement;
  /** The carry-over rule today's Effective Policy sets for the Type. */
  rule: CarryOverRule;
  /** The names of the rule's protecting Types, by id, where it has any. */
  protectorNames?: Record<string, string>;
  /**
   * Whether each Leave year has a Carry-over out of it, so takes no
   * Adjustments (ADR 0073): one whose first day a closed year holds.
   */
  closed: { current: boolean; next: boolean };
  /**
   * Why there's no Carry-over into the Leave year today falls in, where
   * there's none and go-live was given.
   */
  none?: string;
  /**
   * In the last three months of the Leave year today falls in, given the
   * Standing days, what its end would carry over and lapse as the Policy
   * stands, for a Worker still employed the day after it.
   */
  forecast?: YearEnd;
  /**
   * That its end makes no Carry-over, as the Worker leaves by then
   * (`employedPast`).
   */
  endsCarryingNothing?: true;
}

/** A Worker's Entitlements, this Leave year and the next. */
export interface WorkerEntitlements {
  /** The calendar year the Leave year today falls in starts in. */
  year: number;
  current: LeaveYearBounds;
  next: LeaveYearBounds;
  /** One per Type that counts, in the Effective Policy's order. */
  entitlements: TypeEntitlement[];
}

/**
 * The Entitlements of a Worker in `country`, of `accountId` (Archived or
 * not), employed from `startDate` to `leavingDate`, if any, with their
 * `adjustments` and `carryOvers`, under the
 * Policies in use and the Types there are, on `today`. Given their
 * Standing `days`, each Carry-over's Lapse is taken off once it has
 * expired, and the year's end forecast in its last three months, unless
 * they leave by then; given
 * the day carry-over went live (`goLive`), a Type with no Carry-over into
 * this Leave year says why. Given what their Holidays are counted from
 * (`holidays`), the Type they float into gains its Floating Holidays.
 */
export function workerEntitlements({
  policies,
  types,
  worker,
  adjustments,
  carryOvers = [],
  days,
  protectingDays = [],
  pausing = [],
  goLive,
  holidays,
  patterns = [],
  today,
}: {
  policies: readonly PolicyLayer[];
  types: readonly Type[];
  worker: {
    country: string;
    accountId: string | null;
    accountArchived: boolean;
    startDate: string;
    leavingDate?: string | null;
    /** The day their Length of service counts from, if before it. */
    serviceDate?: string | null;
  };
  adjustments: readonly Adjustment[];
  carryOvers?: readonly CarryOver[];
  /** The Worker's Standing days, of any Type, this Leave year at least. */
  days?: readonly StandingDay[];
  /**
   * The Working days of their Standing leave for an Arrival or an
   * Occasion, which never use a Balance but may protect one (ADR 0085).
   */
  protectingDays?: readonly StandingDay[];
  /** Their Standing Time off this Leave year at least, which may pause Accrual. */
  pausing?: readonly PausingTimeOff[];
  goLive?: string;
  holidays?: HeldHolidays;
  /**
   * Their Working patterns, which with their Standard day give the
   * average working day amounts in the other unit are converted at.
   */
  patterns?: readonly Pick<WorkingPattern, "from" | "minutes">[];
  today: string;
}): WorkerEntitlements {
  const policy = effectivePolicy({
    policies,
    types,
    worker,
    accountArchived: worker.accountArchived,
  });
  const leaveYears = leaveYearsOf({
    leaveYear: policy.leaveYear,
    startDate: worker.startDate,
    carryOvers,
  });
  const thisYear = leaveYearHolding(leaveYears, today);
  const nextYear = leaveYearAfter(leaveYears, thisYear.bounds);
  const { year, bounds: current } = thisYear;
  const { bounds: next } = nextYear;
  const floatingInto = holidays && floatingOf(policy, holidays);
  const standardDay = policy.standardDay.minutes;
  const averageOn = averageWorkingDays(patterns, standardDay);
  return {
    year,
    current,
    next,
    entitlements: policy.types.flatMap(({ type, settings }) => {
      const counting = byCounting(settings.counting, {
        none: () => undefined,
        leaveYear: (perYear) => perYear,
        rolling: () => undefined,
        occasion: () => undefined,
        arrival: () => undefined,
      });
      if (!counting) return [];
      const own = adjustments.filter(({ typeId }) => typeId === type.id);
      const carried = carryOvers.filter(({ typeId }) => typeId === type.id);
      const employment = {
        startDate: worker.startDate,
        leavingDate: worker.leavingDate ?? null,
        serviceDate: worker.serviceDate ?? null,
      };
      const unit = counting.unit ?? "days";
      const inUnit = dayInUnit(unit);
      const use = days && {
        days: days.filter(({ typeId }) => typeId === type.id).map(inUnit),
        today,
      };
      const inTheUnit = { unit, standardDay, averageOn };
      const held =
        floatingInto?.typeId === type.id ? floatingInto.held : undefined;
      // Pro-rated by their Working patterns, where the Type says so.
      const proRating = {
        ...inTheUnit,
        ...(holidays &&
          counting.proRate !== false && {
            proRateBy: proRateByOf(policy, holidays),
          }),
      };
      // Cut, on Accrual, by the Time off that pauses it (ADR 0097), as
      // the Worker's Balance is.
      const accrual = {
        accrual: counting.accrual ?? null,
        ...(counting.pausedBy &&
          counting.pausedBy.length > 0 && {
            paused: { by: counting.pausedBy, pieces: pausing },
          }),
      };
      const entitlementIn = ({ bounds, cutFrom }: WorkerLeaveYear) =>
        entitlementOf({
          allowance: counting.allowance,
          steps: counting.steps,
          ...accrual,
          waitingPeriod: waitingPeriodIn(counting.waitingPeriod),
          bounds,
          cutFrom,
          employment,
          adjustments: own,
          carryOvers: carried,
          use,
          held,
          yearHolding: yearHoldingIn(leaveYears),
          ...proRating,
        });
      const entitlement = entitlementIn(thisYear);
      const noneYet = noneYetOf({
        entitlement,
        bounds: current,
        leaveYears,
        entitlementIn,
        counting,
        employment,
        today,
      });
      const closedAt = ({ start }: LeaveYearBounds) =>
        carried.some(
          ({ yearFirstDay, yearLastDay }) =>
            yearFirstDay <= start && yearLastDay >= start,
        );
      const carriesOver = employedPast(employment.leavingDate, current);
      const forecasting =
        use !== undefined &&
        today >= forecastsFrom(current) &&
        today <= current.end &&
        carriesOver;
      const used = (use?.days ?? [])
        .filter(({ date }) => date >= current.start && date <= current.end)
        .reduce((total, { amount }) => total + amount, 0);
      const rule = ruleEnding(counting.carryOver, thisYear.cutFrom);
      return [
        {
          type: { id: type.id, name: type.name },
          unit,
          current: entitlement,
          ...(noneYet && { noneYet }),
          next: entitlementIn(nextYear),
          rule: counting.carryOver,
          ...(counting.carryOver.protectedBy.length > 0
            ? {
                protectorNames: Object.fromEntries(
                  counting.carryOver.protectedBy.map(({ typeId }) => [
                    typeId,
                    types.find(({ id }) => id === typeId)?.name ?? typeId,
                  ]),
                ),
              }
            : {}),
          ...(!carriesOver && { endsCarryingNothing: true as const }),
          closed: { current: closedAt(current), next: closedAt(next) },
          ...(goLive !== undefined && !entitlement.carryOvers
            ? { none: noCarryOverText(current, employment, goLive) }
            : {}),
          ...(forecasting
            ? {
                forecast: forecastOf(
                  entitlement.days - used,
                  proRatedRule(rule, entitlement, unit),
                  thisYear,
                  protectedAtEndOf(
                    entitlement,
                    thisYear,
                    coveredOf(
                      rule,
                      current,
                      [...(days ?? []), ...protectingDays].map(inUnit),
                    ),
                  ),
                ),
              }
            : {}),
        },
      ];
    }),
  };
}
