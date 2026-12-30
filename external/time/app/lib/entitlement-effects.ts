/**
 * What a change to a Policy does to Entitlements and Balances without counting
 * Time off again, as it's said before it's saved: among leavers, and by when
 * leave can be taken (ADR 0125). Pure and client-safe.
 */
import type { CountingEffects } from "./counting-change.ts";
import { type LeaversEffect, leaversEffectLines } from "./leavers-effect.ts";
import { type TakenEffect, takenEffectLines } from "./taken-effect.ts";

/** Each by Type, none where it changes nobody's. */
export interface EntitlementEffects {
  leavers: LeaversEffect[];
  taken: TakenEffect[];
}

/** The same of each way a Type's dialog may leave it. */
export type EntitlementEffectsByWay = Partial<
  Record<keyof CountingEffects, EntitlementEffects>
>;

/** What `effects` do, in sentences, each said once. */
export const entitlementEffectLines = (
  { leavers, taken }: EntitlementEffects,
  nameOf: (typeId: string) => string | undefined,
) => [
  ...new Set([
    ...leavers.flatMap((one) =>
      leaversEffectLines(one, nameOf(one.typeId) ?? "a Type"),
    ),
    ...takenEffectLines(taken, nameOf),
  ]),
];
