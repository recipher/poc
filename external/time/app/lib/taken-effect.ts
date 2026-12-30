/**
 * What a change to when a Type's leave can be taken (ADR 0125) does to
 * Balances, as a Policy says it before it's saved. Pure and client-safe.
 */
import { type CountingEffects, namedUpTo } from "./counting-change.ts";
import {
  isTakenNextYear,
  type PerLeaveYear,
  perYearOf,
  type TypeSettings,
} from "./policies.ts";

/** Whose Balances of a Type change with when its leave can be taken, by name. */
export interface TakenEffect {
  typeId: string;
  /** Those whose leave this Leave year can no longer be used in it. */
  stops: string[];
  /** Those who can now use it in this Leave year. */
  starts: string[];
}

/** The same of each way a Type's dialog may leave it, nothing for nobody. */
export type TakenEffects = Partial<
  Record<keyof CountingEffects, TakenEffect | undefined>
>;

/** What decides when a Type's leave can be taken, each inherited on its own. */
export type Taking = Pick<PerLeaveYear, "accrual" | "canBeTaken">;

/** What `settings` say of it, with what they leave to the settings `above` taken from those. */
export function takingIn(
  settings: TypeSettings | undefined,
  above?: TypeSettings,
): Taking | undefined {
  const own = settings && perYearOf(settings);
  const over = above && perYearOf(above);
  return (
    own && {
      accrual: own.accrual ?? over?.accrual ?? null,
      canBeTaken: own.canBeTaken ?? over?.canBeTaken ?? null,
    }
  );
}

/** Whether leave taken by `taking` waits for the next Leave year. */
export const waitsForNextYear = (taking: Taking | undefined) =>
  taking !== undefined && isTakenNextYear(taking);

/**
 * Whether a change from `now` to `next` may change when anybody's leave can be
 * taken: by either part alone too, as a Policy below may set only the other.
 */
export const takingMayAffect = (
  now: Taking | undefined,
  next: Taking | undefined,
) =>
  (now?.accrual ?? "upfront") !== (next?.accrual ?? "upfront") ||
  (now?.canBeTaken ?? "asEarned") !== (next?.canBeTaken ?? "asEarned");

const changing = (names: readonly string[]) =>
  names.length === 1
    ? `the Balance of ${namedUpTo(names)} changes`
    : `the Balances of ${namedUpTo(names)} change`;

/** What `effects` do, a sentence for each way a Type's Balances change. */
export function takenEffectLines(
  effects: readonly TakenEffect[],
  nameOf: (typeId: string) => string | undefined,
): string[] {
  const lines = effects.flatMap(({ typeId, stops, starts }) => {
    const name = nameOf(typeId) ?? "A Type";
    return [
      ...(stops.length > 0
        ? [
            `${name}: ${changing(stops)}. This Leave year’s leave stops being usable in it, and can be taken from the next.`,
          ]
        : []),
      ...(starts.length > 0
        ? [
            `${name}: ${changing(starts)}. This Leave year’s leave starts being usable in it, not only from the next.`,
          ]
        : []),
    ];
  });
  return lines.length === 0
    ? []
    : [...lines, "Leave years that have ended stay as they are."];
}
