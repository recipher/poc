/**
 * What a Worker is waiting for in a Leave year that gives nothing yet, and from
 * when (ADR 0104, ADR 0125). Pure and client-safe.
 */
import { employedFrom } from "./accrual.ts";
import type { Employment, Entitlement } from "./balances.ts";
import {
  type LeaveYearBounds,
  leaveYearHolding,
  type WorkerLeaveYear,
  type WorkerLeaveYears,
  yearHoldingIn,
} from "./leave-year.ts";
import {
  isTakenNextYear,
  type PerLeaveYear,
  waitingPeriodIn,
} from "./policies.ts";
import { lastStepTold } from "./steps.ts";

export interface NoneYet {
  from: string;
  days: number;
  earnedMonthly?: true;
  amountUntold?: true;
  /** Whether it's as what's earned can be taken only from then (ADR 0125). */
  takenNextYear?: true;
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
  counting,
  employment,
  today,
  notKnown,
}: {
  entitlement: Entitlement;
  bounds: LeaveYearBounds;
  leaveYears: WorkerLeaveYears;
  entitlementIn: (leaveYear: WorkerLeaveYear) => Entitlement;
  counting: PerLeaveYear;
  employment: Employment;
  today: string;
  /** Whether what's carried into it can't be known yet. */
  notKnown: boolean;
}): NoneYet | undefined {
  if (entitlement.days !== 0 || today > bounds.end) return;
  const { startDate } = employment;
  if (isTakenNextYear(counting)) {
    if (notKnown && startDate < bounds.start) return;
    const { day } = employedFrom(
      startDate,
      waitingPeriodIn(counting.waitingPeriod),
      { bounds },
    );
    const { forNextYear } =
      day <= bounds.end
        ? entitlement
        : entitlementIn(leaveYearHolding(leaveYears, day));
    return (
      forNextYear && {
        from: forNextYear.usableFrom,
        days: forNextYear.days,
        amountUntold: true,
        takenNextYear: true,
      }
    );
  }
  const { accrual, allowance, steps } = counting;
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
