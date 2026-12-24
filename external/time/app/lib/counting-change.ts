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
import type { RollingRuns } from "./rolling-setting.ts";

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
  /** Which way it runs, per Rolling period alone. */
  runs?: RollingRuns | undefined;
}

/**
 * Whether going from `before` to `after` starts Rolling periods over leave
 * already there: counted so for the first time, or run the other way.
 */
export const startsRolling = (
  before: Pick<CountingWay, "per" | "runs">,
  after: Pick<CountingWay, "per" | "runs"> | undefined,
) =>
  after?.per === "rolling" &&
  (before.per !== "rolling" || before.runs !== after.runs);

/**
 * Whether going from `before` to `after` stops Rolling periods, and so
 * their Adjustments, counting.
 */
export const stopsRolling = (
  before: Pick<CountingWay, "per">,
  after: Pick<CountingWay, "per"> | undefined,
) => before.per === "rolling" && after?.per !== "rolling";

/**
 * What one change does, in numbers, among the Workers in use the Policy
 * reaches.
 */
export interface CountingEffect {
  /** Workers with some left for an Occasion that takes no more. */
  noMore: number;
  /** Workers whose Time off, with no Occasion, stops counting. */
  uncounted: number;
  /** Workers whose leave with no Occasion Rolling periods start to count. */
  rolled: number;
  /** Adjustments that stop counting, to a Leave year or a Rolling period. */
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
  { noMore, uncounted, rolled, adjustments, keptUnits }: CountingEffect,
  family: Family,
): string[] {
  const leave = family === "absence" ? "Absence" : "Leave";
  const lines = [
    noMore > 0 &&
      `${counted(noMore, "Worker has", "Workers have")} some left for something already here. They can’t take any more of it.`,
    uncounted > 0 &&
      `${leave} already entered, for ${counted(uncounted, "Worker", "Workers")}, will count against nothing.`,
    rolled > 0 &&
      `${leave} already taken counts at once, and may show some Workers as over.`,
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
 * Occasion, or starts or stops Rolling periods, and it's in use.
 */
export const countingMayAffect = (
  type: Pick<Type, "archived">,
  now: Pick<CountingWay, "per" | "runs"> | undefined,
  next: readonly (Pick<CountingWay, "per" | "runs"> | undefined)[],
) =>
  !type.archived &&
  now !== undefined &&
  ([now, ...next].some((way) => way?.per === "occasion") ||
    next.some((way) => startsRolling(now, way) || stopsRolling(now, way)));
