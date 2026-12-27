/** How the Steps that stand (ADR 0105) are kept by a form that sends none. */
import { inheritUnit, type TypeSettings } from "../lib/policies.ts";
import { stepsValues } from "../lib/steps-form.ts";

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
