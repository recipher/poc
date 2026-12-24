import type { TypedCase } from "../../lib/case-differences";
import {
  caseAmountText,
  type CaseValues,
  type OccasionCase,
} from "../../lib/cases";
import type { OccasionUnit, Type } from "../../lib/policies";
import {
  deadlineTyped,
  type TypedDeadline,
  typedDeadlineOf,
} from "./deadline-values";
import {
  amountOf,
  type NamedPolicy,
  titleName,
  type Typed,
  typedOf,
} from "./dialog-values";

/** The Cases dialog's title, wherever its list is set from. */
export const casesTitle = (type: Type, policy: NamedPolicy) =>
  `${type.name}’s Cases in ${titleName(policy)}`;

export const casesDescription =
  "In the order the Worker picks from. An Occasion keeps the Case it was made with, whatever changes here.";

/** A Case as the dialog edits it: what's typed, and a key for its line. */
export interface EditedCase {
  key: number;
  name: string;
  noFixedAmount: boolean;
  allowance: Typed;
  deadline: TypedDeadline;
}

/** `one` as it starts in the dialog, its amount blank where `blank`. */
export const editedCaseOf = (
  one: OccasionCase,
  key: number,
  unit: OccasionUnit,
  blank = false,
): EditedCase => ({
  key,
  name: one.name,
  noFixedAmount: one.allowance === null,
  allowance: typedOf(blank ? null : one.allowance, unit),
  deadline: typedDeadlineOf(undefined, one),
});

/** A Case just added: nothing said of it yet. */
export const newCase = (key: number): EditedCase => ({
  key,
  name: "",
  noFixedAmount: false,
  allowance: { value: "", minutes: "" },
  deadline: typedDeadlineOf(undefined, { deadline: null, mostBlocks: null }),
});

/** `edited` as the form sends it: a single amount's fields, as typed. */
export const caseValuesOf = ({
  name,
  noFixedAmount,
  allowance,
  deadline,
}: EditedCase): CaseValues => ({
  name,
  ...(noFixedAmount
    ? { noFixedAmount: "on" }
    : {
        occasionAllowance: allowance.value,
        occasionAllowanceMinutes: allowance.minutes,
      }),
  ...(deadline.by !== "none" && {
    deadlineBy: deadline.by,
    deadlineCount: deadline.count,
    deadlineUnit: deadline.unit,
  }),
  ...(deadline.blocksLimited && {
    blocksLimited: "on",
    mostBlocks: deadline.blocks,
  }),
});

/** `edited` as a Case, its Allowance missing until one is typed. */
export function typedCaseOf(
  { name, noFixedAmount, allowance, deadline }: EditedCase,
  unit: OccasionUnit,
): TypedCase {
  const typed = `${allowance.value}${allowance.minutes}`.trim() !== "";
  return {
    name,
    allowance: noFixedAmount
      ? null
      : typed
        ? amountOf(allowance, unit)
        : undefined,
    ...deadlineTyped(deadline),
  };
}

/** What `edited` gives, as its line says it: "10 days · up to 1 Block". */
export function caseLineText(edited: EditedCase, unit: OccasionUnit) {
  const { allowance, ...rest } = typedCaseOf(edited, unit);
  return allowance === undefined
    ? "No amount yet"
    : caseAmountText({ allowance, ...rest }, unit);
}
