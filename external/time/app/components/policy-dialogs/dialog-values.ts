import type { Resolved } from "../../lib/effective-policy";
import {
  type PolicyEntry,
  protectorField,
  type Unit,
} from "../../lib/policies";
import type { GridLayer } from "../policy-grid";

/** The Policy a dialog writes to, named. */
export type NamedPolicy = GridLayer;

/** A Policy's name as a dialog's title says it: "the Default Policy", "Netherlands". */
export const titleName = (policy: NamedPolicy) =>
  policy.country === null ? "the Default Policy" : policy.name;

/** The protecting Types' fields among a form's `values`. */
export const sentProtectors = (values: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(values).filter(([field]) =>
      field.startsWith(protectorField("")),
    ),
  );

/** An amount as typed: its number, and in hours the minutes beside it. */
export interface Typed {
  value: string;
  minutes: string;
}

/** `amount` in `unit` as typed, blank for none. */
export const typedOf = (
  amount: number | null | undefined,
  unit: Unit,
): Typed =>
  amount === null || amount === undefined
    ? { value: "", minutes: "" }
    : unit === "hours"
      ? { value: String(Math.floor(amount / 60)), minutes: String(amount % 60) }
      : { value: String(amount), minutes: "" };

/** What `typed` comes to in `unit`, in minutes in hours; `NaN` if it isn't one. */
export const amountOf = ({ value, minutes }: Typed, unit: Unit) =>
  unit === "hours"
    ? Number(value || 0) * 60 + Number(minutes || 0)
    : value.trim() === ""
      ? Number.NaN
      : Number(value);

/** As `amountOf`, or nothing where it's blank or isn't an amount. */
export function givenOf(typed: Typed, unit: Unit) {
  const amount = amountOf(typed, unit);
  return (typed.value.trim() !== "" || typed.minutes.trim() !== "") &&
    Number.isFinite(amount)
    ? amount
    : undefined;
}

/** What the button that hands a Type back to the layer above says. */
export function handBackLabel(
  policy: NamedPolicy,
  entry: PolicyEntry,
  above: Resolved<NamedPolicy> | undefined,
) {
  if (policy.country === null) return "Stop offering";
  if (above) return `Use ${above.from.name}`;
  return entry === "withdrawn" ? "Stop withdrawing" : "Stop offering here";
}
