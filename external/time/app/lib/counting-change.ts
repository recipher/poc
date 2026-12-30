/**
 * What a change to how a Type counts does to what's already there (ADR
 * 0103), as the Type's dialog says it before it's saved: it rewrites
 * nothing, refuses nothing, and is undone by changing it back. Pure and
 * client-safe.
 */
import type { CountingPer, Family, OccasionUnit, Type } from "./policies.ts";
import { listed } from "./listed.ts";
import { countedIn } from "./occasions.ts";
import type { RollingRuns } from "./rolling-setting.ts";
import type { Unit } from "./unit-facts.ts";

export const countingPers = [
  "none",
  "leaveYear",
  "rolling",
  "occasion",
  "arrival",
] as const satisfies readonly CountingPer[];

export interface CountingWay {
  per: CountingPer;
  unit: Unit;
  runs?: RollingRuns | undefined;
}

export const startsRolling = (
  before: Pick<CountingWay, "per" | "runs">,
  after: Pick<CountingWay, "per" | "runs"> | undefined,
) =>
  after?.per === "rolling" &&
  (before.per !== "rolling" || before.runs !== after.runs);

export const stopsRolling = (
  before: Pick<CountingWay, "per">,
  after: Pick<CountingWay, "per"> | undefined,
) => before.per === "rolling" && after?.per !== "rolling";

export interface CountingEffect {
  noMore: number;
  uncounted: number;
  rolled: number;
  adjustments: number;
  /** How many Yearly additions stop counting, of those made for the Worker's Country. */
  yearlyAdditions: number;
  keptUnits: OccasionUnit[];
}

export interface CountingEffects {
  set: CountingEffect;
  clear: CountingEffect;
  withdraw: CountingEffect;
}

/**
 * What bringing a Type into or out of calendar days, or having it count
 * others of them, does among the Workers in use the Policy reaches (ADR 0119).
 */
export interface SwitchEffect {
  workers: number;
  below: string[];
}

export interface SetupEffect extends SwitchEffect {
  typeIds: string[];
}

export type SwitchEffects = Partial<
  Record<keyof CountingEffects, SwitchEffect | undefined>
>;

const mostNamed = 10;

/** `names` as a sentence lists them, past the first ten only how many more. */
export function namedUpTo(names: readonly string[]) {
  const named = names.slice(0, mostNamed);
  const more = names.length - named.length;
  if (more > 0) named.push(`${more} more`);
  return listed(named);
}

export function switchEffectLines({ workers, below }: SwitchEffect): string[] {
  if (workers === 0) return [];
  return [
    `This affects ${counted(workers, "Worker", "Workers")}: Time off in a Leave year still open is counted again, days gone included, and Yearly additions, Adjustments and Carry-overs convert.`,
    below.length === 0
      ? "Nobody’s Balance would fall below nothing."
      : `${below.length === 1 ? "The Balance" : "The Balances"} of ${namedUpTo(below)} would fall below nothing.`,
  ];
}

/**
 * Whether a change of `type` from `now` to one of `next`, by the units it
 * counts in, may bring it into or out of calendar days, or have it count
 * others of them: calendar days on either side, of one in use.
 */
export const switchMayAffect = (
  type: Pick<Type, "archived">,
  now: Unit | undefined,
  next: readonly (Unit | undefined)[],
) =>
  !type.archived &&
  now !== undefined &&
  [now, ...next].includes("calendarDays");

/** "1 Worker has", "8 Workers have". */
const counted = (count: number, one: string, more: string) =>
  `${count} ${count === 1 ? one : more}`;

/**
 * What `effect` does to a Type of `family`, a sentence each and only those
 * that apply, ending with how to undo it; nothing where nothing applies.
 */
export function countingEffectLines(
  {
    noMore,
    uncounted,
    rolled,
    adjustments,
    yearlyAdditions,
    keptUnits,
  }: CountingEffect,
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
    yearlyAdditions > 0 &&
      `${counted(yearlyAdditions, "Yearly addition stops", "Yearly additions stop")} counting.`,
    adjustments > 0 &&
      `${counted(adjustments, "Adjustment stops", "Adjustments stop")} counting.`,
    keptUnits.length > 0 &&
      `Anything already here keeps counting in ${keptUnits.map((unit) => countedIn[unit]).join(" or ")}.`,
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
