/**
 * What of an Allowance a Worker has for the part of a Leave year they're
 * employed in (ADR 0069), as `entitlementOf` counts it. Pure and client-safe.
 */
import type { countedFrom, LateStart } from "./accrual.ts";
import type { Employment, Entitlement } from "./balances.ts";
import { dayNumber, lastDayWithin } from "./days.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import type { FirstYearByMonth, LeaveYearUnit } from "./policies.ts";
import {
  periodsBackTo,
  periodsOf,
  periodsOnTo,
  type ProRateBy,
  type ProRatedPeriod,
  ratioOver,
} from "./pro-rating.ts";
import { countsEveryDay, roundedUpIn } from "./unit-facts.ts";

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

/** Their Leaving date, where it's before the last day of the Leave year `bounds`. */
export const leavingIn = (
  bounds: LeaveYearBounds,
  { leavingDate }: Pick<Employment, "leavingDate">,
) =>
  leavingDate != null && leavingDate < bounds.end ? leavingDate : undefined;

/**
 * How many full months run from `from` to `to`, inclusive: each to the day
 * before the same date in the next month, by `lastDayWithin`.
 */
function fullMonthsIn(from: string, to: string) {
  let months = 0;
  while (lastDayWithin(from, { count: months + 1, unit: "months" }) <= to) {
    months += 1;
  }
  return months;
}

/**
 * `allowance` cut down to the days of the Leave year `bounds` that `counted`
 * says it counts from, to the Leaving date unless it `givesWholeLastYear`, and
 * by Working pattern: the one in force on the Leaving date for the days after
 * it. The share is of `whole`, the twelve months before any cut.
 *
 * With `byMonth`, its amount for each full month, up to its most, comes in place
 * of the share of all of `allowance` but its Yearly `additions`.
 */
export function proRatedOf({
  allowance,
  byMonth,
  bounds,
  whole,
  counted: { day, reason, wholeFrom },
  leavingDate,
  givesWholeLastYear,
  unit,
  proRateBy,
}: {
  allowance: number;
  byMonth?: FirstYearByMonth & { additions: number };
  bounds: LeaveYearBounds;
  whole: LeaveYearBounds;
  counted: ReturnType<typeof countedFrom>;
  leavingDate: string | undefined;
  givesWholeLastYear: boolean;
  unit: LeaveYearUnit;
  proRateBy?: ProRateBy | undefined;
}): Entitlement {
  const given = {
    ...(wholeFrom !== undefined && { wholeFrom }),
    ...(givesWholeLastYear &&
      leavingDate !== undefined && { wholeTo: leavingDate }),
  };
  const from = reason && day > whole.start ? { day, reason } : undefined;
  const firstDay = from?.day ?? bounds.start;
  const to = givesWholeLastYear ? undefined : leavingDate;
  const periods =
    proRateBy && !countsEveryDay(unit)
      ? periodsOnTo(
          to ?? bounds.end,
          periodsBackTo(
            firstDay,
            periodsOf(
              wholeFrom ?? firstDay,
              leavingDate ?? bounds.end,
              proRateBy,
              unit,
            ),
          ),
        )
      : [];
  const patterned = periods.some(({ patternId }) => patternId !== null);
  if (from === undefined && to === undefined && !patterned && !byMonth) {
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
  const months = byMonth ? fullMonthsIn(firstDay, to ?? bounds.end) : 0;
  const amount = byMonth
    ? (days > 0
        ? (Math.min(byMonth.most, byMonth.amount * months) * worked) / days
        : 0) +
      (byMonth.additions * worked) / of
    : (allowance * worked) / of;
  return {
    allowance,
    days: Math.max(0, roundedUpIn(unit, amount)),
    ...given,
    proRated: {
      ...(from !== undefined ? { from } : {}),
      ...(to !== undefined ? { to } : {}),
      days,
      of,
      ...(patterned ? { periods, ratio: ratioOver(periods) } : {}),
      ...(byMonth && {
        byMonth: {
          amount: byMonth.amount,
          most: byMonth.most,
          months,
          cutsAdditions: byMonth.additions > 0,
        },
      }),
    },
  };
}
