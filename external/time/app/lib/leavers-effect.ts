/**
 * What a change to whether a Type gives leavers the whole last Leave year does
 * to their Entitlements, as a Policy says it before it's saved. Pure and
 * client-safe.
 */
import type { CountingEffects } from "./counting-change.ts";
import {
  givesWholeLastYearFrom,
  perYearOf,
  type TypeSettings,
} from "./policies.ts";

export interface LeaversAffected {
  workers: number;
  /** How many of them have an Adjustment to the Type in their last Leave year. */
  adjusted: number;
}

/** The Workers whose Entitlement to a Type changes in their last Leave year. */
export interface LeaversEffect {
  typeId: string;
  left: LeaversAffected;
  toCome: LeaversAffected;
}

/** The same of each way a Type's dialog may leave it, nothing for nobody. */
export type LeaversEffects = Partial<
  Record<keyof CountingEffects, LeaversEffect | undefined>
>;

/**
 * From which Leave year `settings` give leavers the whole last one, with
 * what they leave to the settings `above` taken from those.
 */
export function wholeLastYearIn(
  settings: TypeSettings | undefined,
  above?: TypeSettings,
) {
  const own = settings && perYearOf(settings);
  const over = above && perYearOf(above);
  return (
    own &&
    givesWholeLastYearFrom({
      wholeLastYearFrom:
        own.wholeLastYearFrom ?? over?.wholeLastYearFrom ?? null,
      accrual: own.accrual ?? over?.accrual ?? null,
    })
  );
}

function linesOf(
  { workers, adjusted }: LeaversAffected,
  typeName: string,
  [one, more]: readonly [string, string],
): string[] {
  if (workers === 0) return [];
  const single = workers === 1;
  const have = single
    ? `They have ${adjusted === 0 ? "no" : "an"} Adjustment`
    : `${adjusted === 0 ? "None" : adjusted} of them ${adjusted > 1 ? "have" : "has"} an Adjustment`;
  return [
    `The Entitlement to ${typeName} of ${single ? `1 Worker ${one}` : `${workers} Workers ${more}`} changes in their last Leave year. ${have} to it in that year.`,
  ];
}

/** What `effect` does, a sentence for those who have left and one for those still to. */
export function leaversEffectLines(
  { left, toCome }: LeaversEffect,
  typeName: string,
): string[] {
  return [
    ...linesOf(left, typeName, [
      "who has already left",
      "who have already left",
    ]),
    ...linesOf(toCome, typeName, [
      "with a Leaving date still to come",
      "with a Leaving date still to come",
    ]),
    ...(left.adjusted + toCome.adjusted > 0
      ? [
          "Adjustments stay as they are, so check that none already makes up the difference.",
        ]
      : []),
  ];
}
