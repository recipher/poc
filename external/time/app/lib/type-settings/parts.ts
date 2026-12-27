/**
 * The parts of a Type's settings its dialogs each send, and how one is put
 * into those that stand when it's saved, so saving one never undoes what
 * another saved since its page loaded. Client-safe.
 */
import { casesIn } from "../cases.ts";
import {
  type DayUnit,
  inheritUnit,
  type PerLeaveYear,
  type PolicyEntry,
  perYearOf,
  protectorField,
  type TypeSettings,
  type Unit,
} from "../policies.ts";
import type { Steps } from "../steps.ts";
import { settingsValues } from "./index.ts";
import { schedulingRulesSetting } from "./scheduling-rules.ts";
import type { Fields } from "./setting.ts";
import { stepsSetting } from "./steps.ts";

/** Those set in dialogs of their own, by the fields each sends. */
const ownParts = {
  steps: stepsSetting.form.owns,
  protectedDays: (field: string) => field.startsWith(protectorField("")),
  schedulingRules: schedulingRulesSetting.form.owns,
  cases: (field: string) => field === "occasionGives" || field === "cases",
};

/** One set in a dialog of its own. */
export type OwnPart = keyof typeof ownParts;

/** A part of a Type's settings: `settings`, the rest, is the Type's own dialog's. */
export type Part = OwnPart | "settings";

export const isPart = (value: string | undefined): value is Part =>
  value === "settings" ||
  (value !== undefined && Object.hasOwn(ownParts, value));

/**
 * The fields that say a form sends `part`, what its amounts are in, `unit`,
 * where it has any, and, for a Policy being set up in one go, which has
 * nothing stored, what it has `drafted` for the Type.
 */
export const partFields = (
  part: Part,
  {
    unit,
    drafted,
  }: { unit?: Unit | undefined; drafted?: PolicyEntry | undefined } = {},
): Record<string, string> => ({
  part,
  ...(unit && { partUnit: unit }),
  ...(drafted && drafted !== "withdrawn" && { draft: JSON.stringify(drafted) }),
});

/** What a Type's settings are where a part is saved. */
export interface Standing {
  /** The Policy's own, or else what the layers above come to: none where neither offers it. */
  settings: TypeSettings | undefined;
  /** What the layers above come to. */
  above: TypeSettings | undefined;
  /** The unit they come to. */
  inherited: DayUnit;
}

/**
 * What the Type's own dialog keeps of the parts set in dialogs of their
 * own, once the Type `counts` so in `unit`: its Protected days and
 * Scheduling rules where it still counts per Leave year, and its Steps in
 * the same unit, as an amount is never carried across units. In a unit only
 * the layer above has it in, it takes that layer's.
 */
export function keptParts(
  { settings, above, inherited }: Standing,
  counts: string | undefined,
  unit: Unit,
): { perYear: PerLeaveYear | undefined; steps: Steps | undefined } {
  const perYear =
    counts === "leaveYear" && settings ? perYearOf(settings) : undefined;
  const abovePerYear = above && perYearOf(above);
  const from =
    perYear && (perYear.unit ?? inherited) === unit
      ? perYear
      : inherited === unit
        ? abovePerYear
        : undefined;
  return { perYear, steps: perYear && from?.steps };
}

/**
 * The parts that the Type's own dialog drops, keeping `kept`: its Cases,
 * where it has any, unless it `keepsCases`.
 */
export function droppedParts(
  settings: TypeSettings | undefined,
  kept: ReturnType<typeof keptParts>,
  keepsCases: boolean,
): OwnPart[] {
  const was = settings && perYearOf(settings);
  return [
    ...(was?.steps && was.steps !== kept.steps ? (["steps"] as const) : []),
    ...(was?.schedulingRules?.length && !kept.perYear
      ? (["schedulingRules"] as const)
      : []),
    ...(casesIn(settings) && !keepsCases ? (["cases"] as const) : []),
  ];
}

/** The fields of `values` that are, or aren't, `part`'s. */
const fieldsOf = (part: OwnPart, values: Fields, own: boolean) =>
  Object.fromEntries(
    Object.entries(values).filter(([field]) => ownParts[part](field) === own),
  );

/**
 * The fields of all a Type's settings, those `sent` for `part` put into
 * those that stand. `changed` where it no longer fits them: its amounts are
 * in another unit, the Type stopped counting the way the part is for, or it
 * would drop a part its dialog didn't say, in `drops`, that it does.
 */
export function withPart(
  part: Part,
  sent: Fields,
  standing: Standing,
): Fields | "changed" {
  const { settings, inherited } = standing;
  if (part === "settings") return withOwnDialog(sent, standing);
  if (!settings) return "changed";
  const { counting } = settings;
  const fits =
    part === "cases"
      ? casesIn(settings) !== undefined
      : counting.per === "leaveYear";
  const inUnit =
    (part !== "steps" && part !== "cases") ||
    sent.partUnit === (counting.unit ?? inherited);
  return fits && inUnit
    ? {
        ...fieldsOf(part, settingsValues(settings, inherited), false),
        ...fieldsOf(part, sent, true),
      }
    : "changed";
}

/** As `withPart`, for the Type's own dialog, which sends all but the parts kept. */
function withOwnDialog(sent: Fields, standing: Standing): Fields | "changed" {
  const { settings, inherited } = standing;
  const inherits = sent.unit === inheritUnit;
  if (inherits && sent.inheritedUnit !== inherited) return "changed";
  const unit = inherits
    ? inherited
    : ((sent.unit as Unit | undefined) ?? "days");
  const kept = keptParts(standing, sent.counts, unit);
  const byCase = sent.counts === "occasion" && sent.occasionGives === "cases";
  const dropped = droppedParts(settings, kept, byCase);
  const said = (sent.drops ?? "").split(",");
  if (dropped.some((part) => !said.includes(part))) return "changed";
  // Its Cases listed in the same go, or those that stand.
  if (byCase && sent.cases === undefined) {
    const standingCases = [settings, standing.above].find(
      (one) => casesIn(one)?.unit === unit,
    );
    return standingCases
      ? { ...sent, ...fieldsOf("cases", settingsValues(standingCases), true) }
      : "changed";
  }
  if (!kept.perYear || !settings) return sent;
  const values = settingsValues(settings, inherited);
  return {
    ...sent,
    ...fieldsOf("protectedDays", values, true),
    ...fieldsOf("schedulingRules", values, true),
    ...stepsSetting.form.write({ steps: kept.steps }, unit),
  };
}
