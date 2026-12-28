/**
 * What the Leave year dialog shows of someone's first Leave years by the
 * start chosen (ADR 0104). It reads the functions a Worker's real figures
 * come from, and works nothing out beside them. Pure and client-safe.
 */
import { entitlementOf } from "./balances.ts";
import { isIsoDate, shortDayText } from "./days.ts";
import { type PolicyLayer, resolveType } from "./effective-policy.ts";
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
  givesWholeFirstYear,
  type PerLeaveYear,
  perYearOf,
  type Type,
  waitingPeriodIn,
} from "./policies.ts";
import { type LeaveYear } from "./leave-year-setting.ts";
import { serviceText } from "./steps-text.ts";

/** A Type the preview can be of, and how the Policy counts it. */
export interface PreviewedType extends Pick<Type, "id" | "name"> {
  counting: PerLeaveYear;
}

/**
 * The Types of `types` that `stack` counts per Leave year, in their order:
 * the first is the first on a Worker's Balance cards.
 */
export const previewedTypesIn = (
  stack: readonly PolicyLayer[],
  types: readonly Type[],
): PreviewedType[] =>
  types.flatMap(({ id, name, archived }) => {
    const resolved = archived ? undefined : resolveType(stack, id);
    const counting = resolved && perYearOf(resolved.settings);
    return counting ? [{ id, name, counting }] : [];
  });

/** One of someone's first Leave years, as the dialog shows it. */
export interface PreviewedYear {
  /** Its first day, which no other has. */
  start: string;
  /** "15 Jul 2026 – 14 Jul 2027". */
  dates: string;
  /** What they'd have of the Type, where one is given: "15 days". */
  amount?: string;
  /** Why it isn't the Type's own Allowance, or has just changed. */
  why?: string;
}

/** How many of someone's Leave years the dialog shows. */
const previewed = 4;

/**
 * The first Leave years of someone who starts on `startDate`, on a Policy
 * that starts them on `leaveYear`, with what they'd have of a Type it counts
 * by `counting`: full-time, with nothing carried over and no Floating
 * Holidays. None where `startDate` isn't a date, as while it's typed.
 */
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
        steps: counting.steps,
        accrual: counting.accrual ?? null,
        waitingPeriod: waitingPeriodIn(counting.waitingPeriod),
        wholeFirstYear: givesWholeFirstYear(counting),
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

/**
 * Why `entitlement` is what it is, with the Step it's `newly` from, if any,
 * in a Leave year they're employed in only from `partway` through it, or all
 * of.
 */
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
    ...(days < allowance && proRated?.from
      ? [
          `of ${amountText(allowance, unit)}, ${partYearText(proRated.from, partway)}`,
        ]
      : []),
    ...(wholeFrom !== undefined ? ["a part year, given whole"] : []),
    ...(newly
      ? [`${serviceText(newly.months)} on ${shortDayText(newly.reachedOn)}`]
      : []),
  ];
  return reasons.length > 0 ? { why: reasons.join(" · ") } : {};
}
