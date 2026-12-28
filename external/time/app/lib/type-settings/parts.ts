/**
 * The parts of a Type's settings its dialogs each send, and how one is put
 * into those that stand when it's saved, so saving one never undoes what
 * another saved since its page loaded. Client-safe.
 */
import { casesIn } from "../cases.ts";
import {
  inheritUnit,
  type LeaveYearUnit,
  perYearOf,
  type PolicyEntry,
  protectorField,
  takesSchedulingRules,
  type TypeSettings,
  type Unit,
} from "../policies.ts";
import { settingsValues } from "./index.ts";
import type { Fields } from "./setting.ts";
import { stepsSetting } from "./steps.ts";

/** Those set in dialogs of their own, by the fields each sends. */
const ownParts = {
  steps: (field: string) => field === "steps" || field === "stepsCountFrom",
  protectedDays: (field: string) => field.startsWith(protectorField("")),
  schedulingRules: (field: string) => field === "schedulingRules",
  cases: (field: string) => field === "occasionGives" || field === "cases",
};

/** One set in a dialog of its own. */
type OwnPart = keyof typeof ownParts;

/** A part of a Type's settings: `settings`, the rest, is the Type's own dialog's. */
export type Part = OwnPart | "settings";

export const isPart = (value: string | undefined): value is Part =>
  value === "settings" ||
  (value !== undefined && Object.hasOwn(ownParts, value));

/**
 * The fields that say a form sends `part`, what its amounts are in, `unit`,
 * where it has any, and, in the `setup` of a Policy in one go, which has
 * nothing stored, what it drafts for the Type and the unit it shows the
 * layers above come to.
 */
export const partFields = (
  part: Part,
  {
    unit,
    setup,
  }: {
    unit?: Unit | undefined;
    setup?:
      { entry: PolicyEntry | undefined; inherited: LeaveYearUnit } | undefined;
  } = {},
): Record<string, string> => ({
  part,
  ...(unit && { partUnit: unit }),
  ...(setup && { draftInherits: setup.inherited }),
  ...(setup?.entry &&
    setup.entry !== "withdrawn" && { draft: JSON.stringify(setup.entry) }),
});

/** What a Type's settings are where a part is saved. */
export interface Standing {
  /** The Policy's own, or else what the layers above come to: none where neither offers it. */
  settings: TypeSettings | undefined;
  /** What the layers above come to. */
  above: TypeSettings | undefined;
  /** The unit they come to. */
  inherited: LeaveYearUnit;
}

/** How the Type's own dialog has it count. */
export interface OwnDialogChoice {
  counts: string | undefined;
  unit: Unit;
  /** Whether it's by Case, per Occasion. */
  byCase: boolean;
}

/**
 * What the Type's own dialog, with its `choice`, does with the parts set in
 * dialogs of their own. It keeps its Protected days where it still counts
 * per Leave year (`perYear`), its Scheduling rules where its unit takes them
 * too (`rules`), and its `steps` and
 * Cases (`listing`) in the same unit, as an amount is never carried across
 * units. In a unit only the layer above has those in, it takes that
 * layer's. `drops` and `takes` name what it so loses and gains, which the
 * dialog sends, so a save that would lose or gain anything else is refused.
 */
export function ownDialogParts(
  { settings, above, inherited }: Standing,
  { counts, unit, byCase }: OwnDialogChoice,
) {
  const was = settings && perYearOf(settings);
  const perYear = counts === "leaveYear" ? was : undefined;
  const rules = perYear !== undefined && takesSchedulingRules(unit);
  const abovePerYear = above && perYearOf(above);
  const ownUnit = perYear && (perYear.unit ?? inherited) === unit;
  const from = ownUnit
    ? perYear
    : inherited === unit
      ? abovePerYear
      : undefined;
  const steps = perYear && from?.steps;
  const cases = casesIn(settings);
  const keepsCases = counts === "occasion" && byCase;
  const listing = keepsCases
    ? [settings, above].find((one) => casesIn(one)?.unit === unit)
    : undefined;
  const named = (parts: Partial<Record<OwnPart, unknown>>) =>
    Object.entries(parts).flatMap(([part, does]) => (does ? [part] : []));
  return {
    perYear,
    rules,
    steps,
    listing,
    drops: named({
      steps: was?.steps && was.steps !== steps,
      protectedDays: was?.carryOver.protectedBy.length && !perYear,
      schedulingRules: was?.schedulingRules?.length && !rules,
      cases: cases && !keepsCases,
    }),
    takes: named({
      steps: steps && !ownUnit,
      cases: listing && cases?.unit !== unit,
    }),
  };
}

/** The fields of `values` that are, or aren't, `part`'s. */
const fieldsOf = (part: OwnPart, values: Fields, own: boolean) =>
  Object.fromEntries(
    Object.entries(values).filter(([field]) => ownParts[part](field) === own),
  );

/**
 * The fields of all a Type's settings, those `sent` for `part` put into
 * those that stand. `changed` where it no longer fits them: its amounts are
 * in another unit, the Type stopped counting the way the part is for, or the
 * Type's own dialog would drop or take a part it didn't say it does.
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
      : counting.per === "leaveYear" &&
        (part !== "schedulingRules" ||
          takesSchedulingRules(counting.unit ?? inherited));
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
  const { perYear, rules, steps, listing, drops, takes } = ownDialogParts(
    standing,
    {
      counts: sent.counts,
      unit,
      byCase: sent.occasionGives === "cases",
    },
  );
  const unsaid = (does: readonly string[], said = "") =>
    does.some((part) => !said.split(",").includes(part));
  // Cases listed in the same go are its own.
  const lists = sent.cases !== undefined;
  if (unsaid(drops, sent.drops)) return "changed";
  if (!lists && unsaid(takes, sent.takes)) return "changed";
  if (sent.counts === "occasion" && sent.occasionGives === "cases" && !lists) {
    return listing
      ? {
          ...sent,
          ...fieldsOf("cases", settingsValues(listing, inherited), true),
        }
      : "changed";
  }
  if (!perYear || !settings) return sent;
  const values = settingsValues(settings, inherited);
  return {
    ...sent,
    ...fieldsOf("protectedDays", values, true),
    ...(rules && fieldsOf("schedulingRules", values, true)),
    ...stepsSetting.form.write({ steps }, unit),
  };
}
