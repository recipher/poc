/**
 * How a Policy's Steps (ADR 0105) differ from the layer above's, for the
 * marks in the grid and the Steps dialog, and where they give less. Notes,
 * never refusals. Pure and client-safe.
 */
import { comparesWith, type DayCount } from "./day-counts.ts";
import { amountText, type LeaveYearUnit } from "./policies.ts";
import { type Step, inOrderOfService } from "./steps.ts";
import { serviceOfText } from "./steps-text.ts";

/** A list of Steps, in any order, and the unit their Allowances are in. */
interface StepList<S extends Step = Step> {
  unit: LeaveYearUnit;
  list: readonly S[];
}

/** One of a Policy's Steps against the layer above's list. */
export interface StepDifference<S extends Step = Step> {
  step: S;
  /** Whether the layer above has none at its Length of service. */
  added: boolean;
  /** What the layer above gives from then, where that differs: "11 days". */
  was?: string;
}

/**
 * Each Step of `own` against the one at its Length of service in `above`,
 * in `own`'s order, and those of `above` it leaves out.
 */
export function stepDifferences<S extends Step>(
  own: StepList<S>,
  above: StepList,
): { steps: StepDifference<S>[]; leftOut: Step[] } {
  return {
    steps: own.list.map((step) => {
      const there = above.list.find(({ months }) => months === step.months);
      const same =
        there?.allowance === step.allowance && own.unit === above.unit;
      return {
        step,
        added: there === undefined,
        ...(there && !same && { was: amountText(there.allowance, above.unit) }),
      };
    }),
    leftOut: above.list.filter(
      ({ months }) => !own.list.some((step) => step.months === months),
    ),
  };
}

/** A Type's Steps over its own Allowance. */
interface Stepped extends StepList {
  allowance: number;
  /** Which days it counts, in calendar days: every day where missing. */
  dayCount?: DayCount | undefined;
}

/**
 * The first Length of service at which `own` gives less than `above`, as a
 * phrase with both amounts: none where it never does, or in another unit or
 * by another Day count. A Step still being typed, its service or Allowance
 * not a number, isn't compared.
 */
export function stepsGiveLess(own: Stepped, above: Stepped): string[] {
  if (!comparesWith(own, above)) return [];
  /** What `of` gives at each Length of service. */
  const giving = ({ allowance, list }: Stepped) => {
    const ordered = inOrderOfService(
      list.filter(({ months }) => Number.isInteger(months) && months > 0),
    );
    return (at: number) =>
      ordered.filter(({ months }) => months <= at).at(-1)?.allowance ??
      allowance;
  };
  const [here, there] = [giving(own), giving(above)];
  const first = [0, ...own.list, ...above.list]
    .map((step) => (typeof step === "number" ? step : step.months))
    .sort((a, b) => a - b)
    .find((months) => here(months) < there(months));
  if (first === undefined) return [];
  return [
    `${first === 0 ? "before any Step" : `at ${serviceOfText(first)}`}, ${amountText(here(first), own.unit)} here and ${amountText(there(first), above.unit)} there`,
  ];
}
