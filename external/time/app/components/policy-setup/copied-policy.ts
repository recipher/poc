/**
 * What a Policy being set up in one go takes from a copy of another, and
 * what it says of the units it had to set to. Pure and client-safe.
 */
import { countryName, isCountry } from "@poc/ui/lib/countries";

import type { ListedPolicy, PolicySetup } from "../../data/policies-data";
import {
  inheritsAmountsUnit,
  inOwnUnit,
  resolveType,
  unitIn,
} from "../../lib/effective-policy";
import {
  type DayUnit,
  type PolicyEntry,
  type Type,
  unitNames,
  unitOf,
} from "../../lib/policies";
import type { GridLayer } from "../policy-grid";

/**
 * A setup as the wizard holds it: the units its Types leave to the layers
 * above are said only as it's added.
 */
export type SetupDraft = Omit<PolicySetup, "inheritedUnits">;

/**
 * The Types whose unit a copy set itself, by id, each with the unit, as the
 * layers above the copied Policy, named `from`, come to another.
 */
export interface CopiedUnits {
  from: string;
  units: Record<string, DayUnit>;
}

/** A Country's name, or its code for one the platform doesn't know. */
const placeName = (country: string) =>
  isCountry(country) ? countryName(country) : country;

/** A listed Policy's name: "Netherlands", "Acme in Netherlands". */
export const listedName = (policy: ListedPolicy) =>
  policy.accountId === null
    ? placeName(policy.country ?? "")
    : `${policy.accountName ?? "Unknown account"} in ${placeName(policy.country ?? "")}`;

/**
 * What the last layer of `sourceStack`, another Policy, sets itself, as a
 * setup for a new Policy under `parentStack`, at an Account's layer or not:
 * a Type it withdraws only a Country Policy may withdraw, and an Archived
 * Type no Policy newly sets. A Type that leaves the unit of its amounts to
 * the layers above goes on doing so where both Policies' come to the same;
 * where they differ it sets its own, `units`, so its amounts stay in it.
 */
export function copied(
  sourceStack: readonly GridLayer[],
  parentStack: readonly GridLayer[],
  types: Type[],
  account: boolean,
): { setup: SetupDraft; units: CopiedUnits["units"] } {
  const source = sourceStack.at(-1)!;
  const aboveSource = sourceStack.slice(0, -1);
  const archived = new Set(
    types.filter((type) => type.archived).map(({ id }) => id),
  );
  const entries = Object.entries(source.entries).filter(
    ([typeId, entry]) =>
      !archived.has(typeId) && !(account && entry === "withdrawn"),
  );
  const units = Object.fromEntries(
    entries.flatMap(([typeId, entry]) => {
      const unit = unitIn(aboveSource, typeId);
      return inheritsAmountsUnit(entry) && unit !== unitIn(parentStack, typeId)
        ? [[typeId, unit]]
        : [];
    }),
  ) as CopiedUnits["units"];
  return {
    setup: {
      leaveYear: source.leaveYear,
      holidays: source.holidays,
      timesheet: source.timesheet,
      entries: Object.fromEntries(
        entries.map(([typeId, entry]) => {
          const unit = units[typeId];
          return [typeId, unit ? inOwnUnit(entry, unit) : entry];
        }),
      ),
    },
    units,
  };
}

/**
 * `copiedUnits` once the setup says `entry` of the Type with `typeId`, or
 * nothing: without it, unless the Type still counts, in the unit copied.
 */
export function unitsAfter(
  copiedUnits: CopiedUnits | undefined,
  typeId: string,
  entry: PolicyEntry | undefined,
): CopiedUnits | undefined {
  if (!copiedUnits) return undefined;
  const { [typeId]: unit, ...others } = copiedUnits.units;
  const kept =
    entry !== undefined &&
    entry !== "withdrawn" &&
    entry.counting.per !== "none" &&
    entry.counting.unit === unit;
  return kept ? copiedUnits : { ...copiedUnits, units: others };
}

/** `unit` as a sentence says it: "hours". */
const unitWord = (unit: keyof typeof unitNames) =>
  unitNames[unit].toLowerCase();

/**
 * Says that the Type with `typeId` sets its own unit where a copy set it,
 * and what the Policy above, `parentName`, counts it in, if it offers it:
 * "Counts in hours here, as in Belgium; the Portugal Policy counts in days".
 */
export function copiedUnitNote(
  copiedUnits: CopiedUnits | undefined,
  typeId: string,
  parentStack: readonly GridLayer[],
  parentName: string,
) {
  const unit = copiedUnits?.units[typeId];
  if (!copiedUnits || !unit) return undefined;
  const above = resolveType(parentStack, typeId);
  const here = `Counts in ${unitWord(unit)} here, as in ${copiedUnits.from}`;
  return above
    ? `${here}; the ${parentName} Policy counts in ${unitWord(unitOf(above.settings))}`
    : here;
}
