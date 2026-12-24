/**
 * What a change to how a Type counts does to what's already there (ADR
 * 0103), as the Type's dialog says it before it's saved: it rewrites
 * nothing, refuses nothing, and is undone by changing it back. Pure and
 * client-safe.
 */
import type {
  CountingPer,
  Family,
  OccasionUnit,
  Type,
  Unit,
} from "./policies.ts";

/** Every way a Type may count. */
export const countingPers = [
  "none",
  "leaveYear",
  "rolling",
  "occasion",
  "arrival",
] as const satisfies readonly CountingPer[];

/** How a Type counts, as far as what's already there depends on it. */
export interface CountingWay {
  per: CountingPer;
  unit: Unit;
}

/**
 * What one change does, in numbers, among the Workers in use the Policy
 * reaches.
 */
export interface CountingEffect {
  /** Workers with some left for an Occasion that takes no more. */
  noMore: number;
  /** Workers whose Time off, with no Occasion, stops counting. */
  uncounted: number;
  /** Adjustments that stop counting. */
  adjustments: number;
  /** The units Occasions keep, where the Type's own is now another. */
  keptUnits: OccasionUnit[];
}

/** What saving, handing the Type back or withdrawing it would each do. */
export interface CountingEffects {
  set: CountingEffect;
  clear: CountingEffect;
  withdraw: CountingEffect;
}

/** A unit as what keeps counting in it is said. */
const keptUnitNames = {
  days: "Working days",
  hours: "hours",
  weeks: "weeks",
  calendarDays: "calendar days",
} as const satisfies Record<OccasionUnit, string>;

/** "1 Worker has", "8 Workers have". */
const counted = (count: number, one: string, more: string) =>
  `${count} ${count === 1 ? one : more}`;

/**
 * What `effect` does to a Type of `family`, a sentence each and only those
 * that apply, ending with how to undo it; nothing where nothing applies.
 */
export function countingEffectLines(
  { noMore, uncounted, adjustments, keptUnits }: CountingEffect,
  family: Family,
): string[] {
  const lines = [
    noMore > 0 &&
      `${counted(noMore, "Worker has", "Workers have")} some left for something already here. They can’t take any more of it.`,
    uncounted > 0 &&
      `${family === "absence" ? "Absence" : "Leave"} already entered, for ${counted(uncounted, "Worker", "Workers")}, will count against nothing.`,
    adjustments > 0 &&
      `${counted(adjustments, "Adjustment stops", "Adjustments stop")} counting.`,
    keptUnits.length > 0 &&
      `Anything already here keeps counting in ${keptUnits.map((unit) => keptUnitNames[unit]).join(" or ")}.`,
  ].filter((line) => line !== false);
  return lines.length === 0
    ? []
    : [...lines, "Changing it back restores all of this."];
}

/**
 * Whether a change of `type` from `now` (none where it isn't offered) to
 * any of `next` could do anything worth saying: one of them counts it per
 * Occasion, and it's in use.
 */
export const countingMayAffect = (
  type: Pick<Type, "archived">,
  now: CountingPer | undefined,
  next: readonly (CountingPer | undefined)[],
) => !type.archived && now !== undefined && [now, ...next].includes("occasion");
