import type { Entitlement } from "./balances.ts";
import {
  type CarryOverRule,
  type LeaveYearUnit,
  withCaps,
} from "./policies.ts";
import { proRatedAmount } from "./pro-rating.ts";

/**
 * `rule` with each Tier's cap pro-rated as `entitlement`'s Allowance was, rounded
 * up to a half day or a minute: by its whole pro-rating figure, the share
 * of the year employed with each period weighted by its Working pattern
 * ratio (ADR 0088); or, for a Carry-over made before that (`partYear`
 * false), by the pattern ratio alone (ADR 0069). As it is where neither
 * cuts it. Its Protected days are never pro-rated.
 */
export function proRatedRule(
  rule: CarryOverRule,
  { proRated }: Pick<Entitlement, "proRated">,
  unit: LeaveYearUnit,
  partYear = true,
): CarryOverRule {
  if (proRated === undefined) return rule;
  const ratio = proRated.ratio ?? 1;
  const figure = partYear ? (proRated.days * ratio) / proRated.of : ratio;
  if (figure === 1) return rule;
  return {
    ...rule,
    tiers: withCaps(rule.tiers, ({ cap }) =>
      typeof cap === "number" ? proRatedAmount(cap, figure, unit) : cap,
    ),
  };
}
