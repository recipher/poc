/**
 * The Cases of a Type counted per Occasion (ADR 0103), as the pages and the
 * data share them: how two are told apart, how one is said, and the fields
 * a form sends them in. Pure and client-safe.
 */
import { deadlineAndBlocksText } from "./deadlines.ts";
import {
  amountText,
  type OccasionAmount,
  type OccasionSetting,
  type OccasionUnit,
  type TypeSettings,
} from "./policies.ts";
import { amountValues } from "./amount-values.ts";

/** A Case (ADR 0103): what a Type is given for, by name, and what it gives. */
export interface OccasionCase extends OccasionAmount {
  name: string;
}

/** A Type's Cases, in the order the Worker picks from. */
export interface OccasionCases {
  cases: readonly OccasionCase[];
}

/** How many Cases a Policy's cell shows before "and 40 more". */
export const casesShown = 10;

/**
 * Whether `gives` lists Cases, rather than giving one amount: a setting's,
 * or one still being typed.
 */
export const listsCases = <A extends object, C>(
  gives: A | { cases: readonly C[] },
): gives is { cases: readonly C[] } => "cases" in gives;

/** The Cases `gives` lists, or nothing where it gives one amount. */
export const casesOf = <A extends object, C>(
  gives: A | { cases: readonly C[] },
): readonly C[] | undefined => (listsCases(gives) ? gives.cases : undefined);

/** A Type's per-Occasion setting with one amount and no Cases. */
export interface OneAmountSetting extends OccasionSetting {
  gives: OccasionAmount;
}

/** `setting` where it gives one amount, or nothing where it lists Cases. */
export const oneAmountOf = (
  setting: OccasionSetting | undefined,
): OneAmountSetting | undefined =>
  setting && !listsCases(setting.gives)
    ? { ...setting, gives: setting.gives }
    : undefined;

/**
 * Whether two Cases are the same, which their names alone say, whatever
 * their capitals: how a list keeps each once, layers are compared, and one
 * Occasion is told from another.
 */
export const isSameCase = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** A Case's settings in a line: "10 days · start within 4 weeks". */
export const caseAmountText = (
  { allowance, ...rest }: OccasionAmount,
  unit: OccasionUnit,
  separator = " · ",
) =>
  [
    allowance === null ? "No fixed amount" : amountText(allowance, unit),
    ...deadlineAndBlocksText(rest),
  ].join(separator);

/** Cases in a line: "Marriage, 5 days; Death of a parent, 3 days". */
export const casesText = (cases: readonly OccasionCase[], unit: OccasionUnit) =>
  cases
    .map((one) => `${one.name}, ${caseAmountText(one, unit, ", ")}`)
    .join("; ");

/** How many Cases, in words: "1 Case", "12 Cases". */
export const caseCountText = (count: number) =>
  `${count} ${count === 1 ? "Case" : "Cases"}`;

/** The form's fields for what an Occasion is given, its amounts in `unit`. */
export const occasionAmountValues = (
  { allowance, deadline, mostBlocks }: OccasionAmount,
  unit: OccasionUnit,
): Record<string, string> => ({
  ...(allowance === null
    ? { noFixedAmount: "on" }
    : amountValues("occasionAllowance", allowance, unit)),
  ...(deadline && {
    deadlineBy: deadline.by,
    deadlineCount: String(deadline.count),
    deadlineUnit: deadline.unit,
  }),
  ...(mostBlocks !== null && {
    blocksLimited: "on",
    mostBlocks: String(mostBlocks),
  }),
});

/** A Case as a form sends it: its name, and its amount's fields as typed. */
export type CaseValues = { name: string } & Record<string, string>;

/**
 * The form's fields for a list of Cases: JSON, in order, each as the fields
 * of a single amount, so what's typed wrong is refused, never read as
 * something else.
 */
export const casesValues = (cases: readonly CaseValues[]) => ({
  occasionGives: "cases",
  cases: JSON.stringify(cases),
});

/** The field an error of `field` of the Case at `index` comes back under. */
export const caseField = (index: number, field: string) =>
  `cases.${index}.${field}`;

/** Whether `gives` says any amount, which another unit would say afresh. */
export const saysAnAmount = (gives: OccasionAmount | OccasionCases) =>
  (casesOf(gives) ?? [gives as OccasionAmount]).some(
    ({ allowance }) => allowance !== null,
  );

/** The Cases a Type with `settings` lists, and their unit: none unless it lists any. */
export function casesIn(
  settings: Pick<TypeSettings, "counting"> | undefined,
): { cases: readonly OccasionCase[]; unit: OccasionUnit } | undefined {
  if (settings?.counting.per !== "occasion") return undefined;
  const { gives, unit } = settings.counting;
  const cases = casesOf(gives);
  return cases && { cases, unit };
}
