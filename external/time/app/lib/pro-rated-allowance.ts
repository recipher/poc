/**
 * What of an Allowance a Worker has for the part of a Leave year they're
 * employed in (ADR 0069), as `entitlementOf` counts it. Pure and client-safe.
 */
import type { countedFrom } from "./accrual.ts";
import type { Employment, Entitlement } from "./balances.ts";
import { dayNumber } from "./days.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import type { LeaveYearUnit } from "./policies.ts";
import {
  periodsBackTo,
  periodsOf,
  periodsOnTo,
  type ProRateBy,
  ratioOver,
} from "./pro-rating.ts";
import { countsEveryDay, roundedUpIn } from "./unit-facts.ts";

/** Their Leaving date, where it's before the last day of the Leave year `bounds`. */
export const leavingIn = (
  bounds: LeaveYearBounds,
  { leavingDate }: Pick<Employment, "leavingDate">,
) =>
  leavingDate != null && leavingDate < bounds.end ? leavingDate : undefined;

/**
 * `allowance` cut down to the days of the Leave year `bounds` it's counted
 * from, to the Leaving date unless it's `givenWhole`, and by Working pattern:
 * the one in force on the Leaving date for the days after it.
 */
export function proRatedOf(
  allowance: number,
  { bounds, whole }: { bounds: LeaveYearBounds; whole: LeaveYearBounds },
  { day, reason, wholeFrom }: ReturnType<typeof countedFrom>,
  {
    leavingDate,
    givenWhole,
  }: { leavingDate: string | undefined; givenWhole: boolean },
  unit: LeaveYearUnit,
  proRateBy?: ProRateBy,
): Entitlement {
  const given = {
    ...(wholeFrom !== undefined && { wholeFrom }),
    ...(givenWhole && leavingDate !== undefined && { wholeTo: leavingDate }),
  };
  const from = reason && day > whole.start ? { day, reason } : undefined;
  const firstDay = from?.day ?? bounds.start;
  const to = givenWhole ? undefined : leavingDate;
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
  return {
    allowance,
    days: Math.max(0, roundedUpIn(unit, (allowance * worked) / of)),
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
