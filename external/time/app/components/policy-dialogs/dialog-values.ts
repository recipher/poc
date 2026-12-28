import type { Resolved } from "../../lib/effective-policy";
import type { OccasionCase } from "../../lib/cases";
import {
  type ArrivalUnit,
  entrySummary,
  familyNames,
  heldInMinutes,
  type OccasionUnit,
  perYearOf,
  type PolicyEntry,
  protectorField,
  type Type,
  type TypeSettings,
  type Unit,
} from "../../lib/policies";
import type { GridLayer } from "../policy-grid";

/** The Policy a dialog writes to, named. */
export type NamedPolicy = GridLayer;

/** A Policy's name as a dialog's title says it: "the Default Policy", "Netherlands". */
export const titleName = (policy: NamedPolicy) =>
  policy.country === null ? "the Default Policy" : policy.name;

/** `unit` where a Type counted per Arrival may be in it, else Working days. */
export const arrivalUnitOf = (unit: Unit): ArrivalUnit =>
  ({
    days: "days" as const,
    hours: "hours" as const,
    weeks: "weeks" as const,
    calendarDays: "days" as const,
  })[unit];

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
    : heldInMinutes(unit)
      ? { value: String(Math.floor(amount / 60)), minutes: String(amount % 60) }
      : { value: String(amount), minutes: "" };

/** What `typed` comes to in `unit`, in minutes in hours; `NaN` if it isn't one. */
export const amountOf = ({ value, minutes }: Typed, unit: Unit) =>
  heldInMinutes(unit)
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

/**
 * What the dialog of a Type's settings says setting `type` in `policy`
 * does, and what the layers above give.
 */
export function settingsDescription(
  type: Type,
  policy: NamedPolicy,
  entry: PolicyEntry | undefined,
  above: Resolved<NamedPolicy> | undefined,
  typeName: (typeId: string) => string | undefined,
) {
  if (policy.country === null) {
    return entry === undefined
      ? `Not offered yet: it starts from ${familyNames[type.family]}’s settings. Saving offers it to every Worker no other Policy withdraws it from.`
      : "Setting it replaces all of its settings.";
  }
  const gives = above
    ? `${above.from.name} gives: ${lowerFirst(entrySummary(above.settings, typeName))}.`
    : "Not offered by the layers above: setting it here adds it.";
  return `${gives} Setting it here replaces all of its settings.`;
}

/** Whether `entry` sets its Type counting per Leave year. */
export const countsPerYear = (entry: PolicyEntry) =>
  entry !== "withdrawn" && perYearOf(entry) !== undefined;

/** As `perYearOf`, per Rolling period. */
export const perRollingOf = ({ counting }: Pick<TypeSettings, "counting">) =>
  counting.per === "rolling" ? counting : undefined;

/** As `perYearOf`, per Occasion. */
export const perOccasionOf = ({ counting }: Pick<TypeSettings, "counting">) =>
  counting.per === "occasion" ? counting : undefined;

/** As `perYearOf`, per Arrival. */
export const perArrivalOf = ({ counting }: Pick<TypeSettings, "counting">) =>
  counting.per === "arrival" ? counting : undefined;

/** What the Cases dialog starts from, handed on from the Type's own. */
export interface Listing {
  /** The fields of the Type's own dialog, as typed. */
  sends: Record<string, string>;
  unit: OccasionUnit;
  cases: readonly OccasionCase[];
  blank: boolean;
}

/** `text` with its first letter in lower case. */
export const lowerFirst = (text: string) =>
  `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
