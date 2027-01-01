/**
 * What the Leave year dialog shows of someone's first Leave years by the
 * start chosen (ADR 0104). It reads the functions a Worker's real figures
 * come from, and works nothing out beside them. Pure and client-safe.
 */
import { formatDate } from "@poc/ui/lib/date";

import { entitlementOf } from "./balances.ts";
import { isIsoDate } from "./days.ts";
import { type PolicyLayer, resolveType } from "./effective-policy.ts";
import { byMonthText } from "./entitlement-text.ts";
import { partYearText } from "./late-start-text.ts";
import { leaveYearDatesText } from "./leave-year-names.ts";
import {
  leaveYearAfter,
  leaveYearHolding,
  leaveYearsOf,
  yearHoldingIn,
} from "./leave-year.ts";
import {
  amountText,
  givesFirstYearByMonth,
  givesWholeFirstYear,
  type PerLeaveYear,
  perYearOf,
  type Type,
  waitingPeriodIn,
} from "./policies.ts";
import { type LeaveYear } from "./leave-year-setting.ts";
import { serviceText } from "./steps-text.ts";
import { noYearlyAdditions } from "./yearly-additions.ts";

export interface PreviewedType extends Pick<Type, "id" | "name"> {
  counting: PerLeaveYear;
}

export const previewedTypesIn = (
  stack: readonly PolicyLayer[],
  types: readonly Type[],
): PreviewedType[] =>
  types.flatMap(({ id, name, archived }) => {
    const resolved = archived ? undefined : resolveType(stack, id);
    const counting = resolved && perYearOf(resolved.settings);
    return counting ? [{ id, name, counting }] : [];
  });

export interface PreviewedYear {
  start: string;
  dates: string;
  amount?: string;
  why?: string;
}

const previewed = 4;

export function previewedYearsOf({
  leaveYear,
  startDate,
  counting,
}: {
  leaveYear: LeaveYear;
  startDate: string;
  counting?: PerLeaveYear | undefined;
}): PreviewedYear[] {
  // A year typed in part is one of the first century.
  if (!isIsoDate(startDate) || startDate < "1900-01-01") return [];
  const leaveYears = leaveYearsOf({ leaveYear, startDate, carryOvers: [] });
  const years: PreviewedYear[] = [];
  let year = leaveYearHolding(leaveYears, startDate);
  let stepBefore: number | undefined;
  for (let count = 0; count < previewed; count++) {
    const { bounds } = year;
    const entitlement =
      counting &&
      entitlementOf({
        allowance: counting.allowance,
        yearlyAdditions: noYearlyAdditions,
        steps: counting.steps,
        accrual: counting.accrual ?? null,
        waitingPeriod: waitingPeriodIn(counting.waitingPeriod),
        wholeFirstYear: givesWholeFirstYear(counting),
        firstYearByMonth: givesFirstYearByMonth(counting),
        unit: counting.unit ?? "days",
        bounds,
        employment: { startDate },
        yearHolding: yearHoldingIn(leaveYears),
      });
    const step = entitlement?.service?.step;
    years.push({
      start: bounds.start,
      dates: leaveYearDatesText(bounds),
      ...(entitlement && {
        amount: amountText(entitlement.days, counting!.unit ?? "days"),
        ...whyOf(
          entitlement,
          counting!.unit ?? "days",
          step?.months === stepBefore ? undefined : step,
          startDate > bounds.start,
        ),
      }),
    });
    stepBefore = step?.months;
    year = leaveYearAfter(leaveYears, bounds);
  }
  return years;
}

function whyOf(
  entitlement: ReturnType<typeof entitlementOf>,
  unit: NonNullable<PerLeaveYear["unit"]>,
  newly: { months: number; reachedOn: string } | undefined,
  partway: boolean,
): { why?: string } {
  const { days, allowance, proRated, waitingPeriod, wholeFrom } = entitlement;
  if (days === 0 && allowance > 0 && waitingPeriod) {
    return { why: "in the Waiting period" };
  }
  const reasons = [
    // A Waiting period cuts a year they're employed all of too.
    ...(proRated?.byMonth
      ? [byMonthText(proRated.byMonth, unit)]
      : days < allowance && proRated?.from
        ? [
            `of ${amountText(allowance, unit)}, ${partYearText(proRated.from, partway)}`,
          ]
        : []),
    ...(wholeFrom !== undefined ? ["a part year, given whole"] : []),
    ...(newly
      ? [`${serviceText(newly.months)} on ${formatDate(newly.reachedOn)}`]
      : []),
  ];
  return reasons.length > 0 ? { why: reasons.join(" · ") } : {};
}
