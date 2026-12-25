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
export const defaultStepsCountFrom: StepsCountFrom = stepsCountFrom[0];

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
export const mostStepYears = 50;
export const mostStepMonths = mostStepYears * 12;

/** `steps` in order of service, as they're stored and read. */
export const inOrderOfService = (steps: readonly Step[]): Step[] =>
  [...steps].sort((a, b) => a.months - b.months);

/** A Step, and the day a Worker reaches it. */
export interface ReachedStep extends Step {
  reachedOn: string;
}

/**
 * The day Length of service is measured on for the Leave year `year`: the
 * first day employed in it for Steps that count `from` the next, otherwise
 * the last.
 */
const measuredOn = (
  from: StepsCountFrom,
  year: LeaveYearBounds,
  { startDate, leavingDate }: Employment,
) =>
  from === "next"
    ? startDate > year.start
      ? startDate
      : year.start
    : leavingDate != null && leavingDate < year.end
      ? leavingDate
      : year.end;

/** What a Worker's Allowance is in one Leave year, and why. */
export interface SteppedAllowance {
  /** The Leave year's one Allowance: `step`'s, or the Type's own before any. */
  allowance: number;
  /** The Step it comes from, none before the first. */
  step?: ReachedStep;
  /**
   * The next Step to change it, with the first day of the Leave year it
   * counts for, or the Start date if later: none after the last, or where
   * they leave first. Where several count from the same Leave year, the
   * last of them, as that's what the year will have.
   */
  next?: ReachedStep & { countsFrom: string };
}

/**
 * The Allowance a Worker has throughout the Leave year `bounds`, of a Type
 * giving `allowance` before the first of its `steps`, if it has any. Length
 * of service counts from the Service date, or the Start date without one, a
 * Step being reached on the same date that many months on, or the month's
 * last day. It's measured on the last day they're employed in the year, or
 * for Steps that count from the next Leave year, the first; one reached on
 * the day measured counts.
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
  const { startDate, serviceDate, leavingDate } = employment;
  const reached = steps.list.map((step): ReachedStep => ({
    ...step,
    reachedOn: addMonths(serviceDate ?? startDate, step.months),
  }));
  const measured = (year: LeaveYearBounds) =>
    measuredOn(steps.countFrom, year, employment);
  const stepIn = (year: LeaveYearBounds) =>
    reached.filter(({ reachedOn }) => reachedOn <= measured(year)).at(-1);

  const step = stepIn(bounds);
  const following = reached.find(
    ({ reachedOn }) => reachedOn > measured(bounds),
  );
  const nextYear = () => {
    if (!following || !yearHolding) return undefined;
    const { reachedOn } = following;
    // Reached before they start, by a Service date, it counts from then.
    const year = yearHolding(reachedOn > startDate ? reachedOn : startDate);
    return steps.countFrom === "next" && reachedOn > measured(year)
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
      !leavesFirst && {
        next: {
          ...stepIn(year)!,
          countsFrom: startDate > year.start ? startDate : year.start,
        },
      }),
  };
}

/** The Length of service behind a Leave year's Allowance, for its card. */
export type ServiceBehind = Pick<SteppedAllowance, "next"> & {
  /** The Service date it counts from, where there is one. */
  serviceDate?: string;
} & (
    | { step: ReachedStep }
    /** Before the first Step: its months, not reached by the day measured. */
    | { step?: undefined; firstStep: number; measuredOn: string }
  );

/**
 * The Length of service behind what `allowanceBySteps` gives, of a Type
 * with `steps`, and the next Step where `yearHolding` is given: never the
 * ones after it.
 */
export function serviceBehind(
  of: Parameters<typeof allowanceBySteps>[0] & { steps: Steps },
): ServiceBehind {
  const { step, next } = allowanceBySteps(of);
  const { serviceDate } = of.employment;
  return {
    ...(step
      ? { step }
      : {
          firstStep: of.steps.list[0]!.months,
          measuredOn: measuredOn(of.steps.countFrom, of.bounds, of.employment),
        }),
    ...(next && { next }),
    ...(serviceDate && { serviceDate }),
  };
}

/**
 * The service, in months, of the last of a Type's `steps` a Worker is told
 * of on `today`, 0 for none: the next one after the Leave year today falls
 * in, or the one behind that year's Allowance where none is to come. Before
 * they start, by their first Leave year.
 */
export function lastStepTold({
  today,
  yearHolding,
  ...of
}: {
  allowance: number;
  steps: Steps;
  employment: Employment;
  yearHolding: (day: string) => LeaveYearBounds;
  today: string;
}): number {
  const { startDate } = of.employment;
  const { step, next } = allowanceBySteps({
    ...of,
    yearHolding,
    bounds: yearHolding(today > startDate ? today : startDate),
  });
  return (next ?? step)?.months ?? 0;
}

/** A rule Steps can be filled in from: "1 more every 2 years, from 3 years, up to 25 days". */
export interface StepsRule {
  /** What each Step adds, in the Type's unit, as `upTo` is. */
  more: number;
  everyYears: number;
  fromYears: number;
  /** The most any Step gives. */
  upTo: number;
}

/**
 * The Steps a rule writes over a Type's own `allowance`: one every so many
 * years from its first, each more than the last by as much, while they give
 * no more than its most, to 50 years. None where it isn't a rule: years
 * that aren't whole or are less than 1, or nothing more.
 */
export function stepsFromRule(
  allowance: number,
  { more, everyYears, fromYears, upTo }: StepsRule,
): Step[] {
  const areYears = [everyYears, fromYears].every(
    (years) => Number.isInteger(years) && years >= 1,
  );
  if (!areYears || !(more > 0)) return [];
  const steps: Step[] = [];
  for (
    let years = fromYears, gives = allowance + more;
    years * 12 <= mostStepMonths && gives <= upTo;
    years += everyYears, gives += more
  ) {
    steps.push({ months: years * 12, allowance: gives });
  }
  return steps;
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
