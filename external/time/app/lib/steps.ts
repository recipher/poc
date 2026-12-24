/**
 * Steps (ADR 0105): how the Allowance of a Type counted per Leave year
 * grows with a Worker's Length of service. `allowanceBySteps` is the one
 * place a Leave year's Allowance is picked and the next Step named: every
 * Entitlement, page and Tool reads from it. Pure and client-safe.
 */
import type { Employment } from "./balances.ts";
import { addDays, addMonths } from "./days.ts";
import type { LeaveYearBounds } from "./leave-year.ts";

/**
 * Which Leave years a Type's Steps count for, the first the default: the
 * one each is reached in, or from the next.
 */
export const stepsCountFrom = ["reachedIn", "next"] as const;
export type StepsCountFrom = (typeof stepsCountFrom)[number];

/** A Length of service, in whole months, and the whole Allowance from then on. */
export interface Step {
  months: number;
  /** In the Type's unit: days, or in hours, minutes. */
  allowance: number;
}

/** A Type's Steps, at least one, in order of service. */
export interface Steps {
  countFrom: StepsCountFrom;
  list: readonly Step[];
}

/** The least and most months of service a Step may be at: 1 month, 50 years. */
export const leastStepMonths = 1;
export const mostStepMonths = 600;

/** `steps` in order of service, as they're stored and read. */
export const inOrderOfService = (steps: readonly Step[]): Step[] =>
  [...steps].sort((a, b) => a.months - b.months);

/** A Step, and the day a Worker reaches it. */
export interface ReachedStep extends Step {
  reachedOn: string;
}

/** What a Worker's Allowance is in one Leave year, and why. */
export interface SteppedAllowance {
  /** The Leave year's one Allowance: `step`'s, or the Type's own before any. */
  allowance: number;
  /** The Step it comes from, none before the first. */
  step?: ReachedStep;
  /**
   * The next Step to change it, with the first day of the Leave year it
   * counts for: none after the last, or where they leave first. Where
   * several count from the same Leave year, the last of them, as that's
   * what the year will have.
   */
  next?: ReachedStep & { countsFrom: string };
}

/**
 * The Allowance a Worker has throughout the Leave year `bounds`, of a Type
 * giving `allowance` before the first of its `steps`, if it has any. Length
 * of service counts from the Start date, a Step being reached on the same
 * date that many months on, or the month's last day. It's measured on the
 * last day they're employed in the year, or for Steps that count from the
 * next Leave year, the first; one reached on the day measured counts.
 *
 * `next` is given only with `yearHolding`, the Worker's Leave year holding
 * a day.
 */
export function allowanceBySteps({
  allowance,
  steps,
  bounds,
  employment,
  yearHolding,
}: {
  allowance: number;
  steps?: Steps | undefined;
  bounds: LeaveYearBounds;
  employment: Employment;
  yearHolding?: (day: string) => LeaveYearBounds;
}): SteppedAllowance {
  if (!steps) return { allowance };
  const { startDate, leavingDate } = employment;
  const reached = steps.list.map((step): ReachedStep => ({
    ...step,
    reachedOn: addMonths(startDate, step.months),
  }));
  const measuredOn = (year: LeaveYearBounds) =>
    steps.countFrom === "next"
      ? startDate > year.start
        ? startDate
        : year.start
      : leavingDate != null && leavingDate < year.end
        ? leavingDate
        : year.end;
  const stepIn = (year: LeaveYearBounds) =>
    reached.filter(({ reachedOn }) => reachedOn <= measuredOn(year)).at(-1);

  const step = stepIn(bounds);
  const following = reached.find(
    ({ reachedOn }) => reachedOn > measuredOn(bounds),
  );
  const nextYear = () => {
    if (!following || !yearHolding) return undefined;
    const { reachedOn } = following;
    const year = yearHolding(reachedOn);
    return steps.countFrom === "next" && reachedOn > year.start
      ? yearHolding(addDays(year.end, 1))
      : year;
  };
  const year = nextYear();
  // They leave before reaching it, or before a Leave year it counts for.
  const leavesFirst =
    leavingDate != null &&
    year !== undefined &&
    (following!.reachedOn > leavingDate || year.start > leavingDate);
  return {
    allowance: step?.allowance ?? allowance,
    ...(step && { step }),
    ...(year &&
      !leavesFirst && { next: { ...stepIn(year)!, countsFrom: year.start } }),
  };
}

/** What may be wrong with one of a Type's Steps. */
export interface StepsProblem {
  /** Its place in the list given. */
  index: number;
  /**
   * Its service isn't whole months from 1 to 600 (`months`), another has
   * the same (`repeated`), or it gives no more than the one before it in
   * order of service, or the first than the Type's own Allowance
   * (`notMore`).
   */
  reason: "months" | "repeated" | "notMore";
}

/**
 * The first thing wrong with `steps`, in any order, over a Type's own
 * `allowance`, their amounts in one unit; nothing where they may be set.
 */
export function stepsProblem(
  allowance: number,
  steps: readonly Step[],
): StepsProblem | undefined {
  const outOfRange = steps.findIndex(
    ({ months }) =>
      !Number.isInteger(months) ||
      months < leastStepMonths ||
      months > mostStepMonths,
  );
  if (outOfRange >= 0) return { index: outOfRange, reason: "months" };
  let before: Step | undefined;
  for (const step of inOrderOfService(steps)) {
    const index = steps.indexOf(step);
    if (step.months === before?.months) return { index, reason: "repeated" };
    if (!(step.allowance > (before?.allowance ?? allowance))) {
      return { index, reason: "notMore" };
    }
    before = step;
  }
  return undefined;
}
