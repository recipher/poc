/** How the Steps a Type's form sends (ADR 0105) are read and checked. */
import { z } from "zod";

import {
  amountText,
  type DayUnit,
  inheritUnit,
  policyMessages as messages,
  type TypeSettings,
} from "../lib/policies.ts";
import { inOrderOfService, type Step, stepsProblem } from "../lib/steps.ts";
import { stepField, stepsValues } from "../lib/steps-form.ts";
import { serviceText } from "../lib/steps-text.ts";
import {
  amountMessage,
  isAmount,
  minutesTyped,
  typedNumber,
} from "./policy-amounts.server.ts";

const stepInput = z.object({
  years: typedNumber,
  months: typedNumber,
  allowance: typedNumber,
  allowanceMinutes: typedNumber,
});

/** A Step as a form sends it, each field as typed. */
export type StepSent = z.infer<typeof stepInput>;

/**
 * The Steps a form sends, as JSON in `steps` (`stepsValues`): none when it
 * sends none (`withStandingSteps` first gives it those that stand), or `undefined` when they aren't a list of Steps, whatever's
 * typed in each, which `stepsIssues` judges.
 */
export function stepsSent(values: unknown): StepSent[] | undefined {
  const { steps: sent } = values as Record<string, unknown>;
  if (sent === undefined || sent === "") return [];
  if (typeof sent !== "string") return undefined;
  try {
    return z.array(stepInput).safeParse(JSON.parse(sent)).data;
  } catch {
    return undefined;
  }
}

/**
 * A Type's form's `values`, with the Steps that stand where it sends no
 * `steps` at all, as a page opened before there were Steps doesn't, so
 * saving it can't take them away: those `standing`, what the Policy or else
 * the layers above it say of the Type, has in the unit sent. A form that
 * sends an empty list has none.
 */
export function withStandingSteps(
  values: Record<string, string>,
  standing: TypeSettings | undefined,
): Record<string, string> {
  if (values.steps !== undefined || values.counts !== "leaveYear") {
    return values;
  }
  const counting = standing?.counting;
  if (counting?.per !== "leaveYear") return values;
  const { steps, unit = "days" } = counting;
  const sent =
    (values.unit === inheritUnit ? values.inheritedUnit : values.unit) ??
    "days";
  return sent === unit ? { ...values, ...stepsValues(steps, unit) } : values;
}

/** Whole months of service typed as years and months, `NaN` for anything else. */
function monthsTyped({ years, months }: StepSent) {
  const parts = [years ?? 0, months ?? 0];
  return parts.every((part) => Number.isInteger(part) && part >= 0)
    ? parts[0]! * 12 + parts[1]!
    : Number.NaN;
}

/** The Steps `sent` come to, their amounts in `unit`, in the order sent. */
const stepsTyped = (sent: readonly StepSent[], unit: DayUnit): Step[] =>
  sent.map((step) => ({
    months: monthsTyped(step),
    allowance:
      (unit === "hours"
        ? minutesTyped(step.allowance, step.allowanceMinutes)
        : step.allowance) ?? Number.NaN,
  }));

/** The Steps `sent` come to once `stepsIssues` finds nothing, in order of service. */
export const stepsOf = (sent: readonly StepSent[], unit: DayUnit) =>
  inOrderOfService(stepsTyped(sent, unit));

/**
 * What's wrong with the Steps `sent`, in `unit`, over a Type's own
 * `allowance`, each said to `issue` under its line (`stepField`): an amount
 * that isn't one, a Length of service out of range or used twice, or a Step
 * that gives no more than the one before it in order of service. Where
 * that's the Allowance itself, it's said of `allowance` too, for the Type's
 * own dialog, which has no lines.
 */
export function stepsIssues(
  sent: readonly StepSent[] | undefined,
  allowance: number | undefined,
  unit: DayUnit,
  issue: (field: string, message: string) => void,
) {
  if (!sent) {
    issue("steps", messages.steps);
    return;
  }
  const steps = stepsTyped(sent, unit);
  const wrong = steps.flatMap((step, index) =>
    isAmount(step.allowance, unit) ? [] : [index],
  );
  for (const index of wrong) issue(stepField(index), amountMessage(unit));
  // An Allowance that isn't one is refused itself.
  if (wrong.length > 0 || !isAmount(allowance, unit)) return;
  const problem = stepsProblem(allowance!, steps);
  if (!problem) return;
  const line = (message: string) => issue(stepField(problem.index), message);
  const { months, allowance: gives } = steps[problem.index]!;
  if (problem.reason === "months") return line(messages.stepMonths);
  if (problem.reason === "repeated") {
    return line(`There’s already a Step at ${serviceText(months)}`);
  }
  const ordered = inOrderOfService(steps);
  const before = ordered[ordered.indexOf(steps[problem.index]!) - 1];
  line(
    `More than the ${amountText(before?.allowance ?? allowance!, unit)} before it`,
  );
  if (!before) {
    issue(
      "allowance",
      `Give less than its first Step, ${amountText(gives, unit)} at ${serviceText(months)}, or change its Steps first`,
    );
  }
}
