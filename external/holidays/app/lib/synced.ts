import { formatDate } from "@poc/ui/lib/date";

import type { Holiday, SyncedValues } from "../data/holidays.server";
import { regionsText } from "./regions";

/** A Holiday's shown values, as Details labels them. */
export type Field = "name" | "date" | "observed" | "regions";

/** Each field's label, in the order Details shows them. */
export const fieldLabels: Record<Field, string> = {
  name: "Name",
  date: "Date",
  observed: "Observed date",
  regions: "Regions",
};

type Values = Pick<SyncedValues, Field>;

/**
 * `values`' `field` as text, as Details shows it: Regions by name, from
 * `regionNames`.
 */
export function fieldText(
  values: Values,
  field: Field,
  regionNames?: ReadonlyMap<string, string>,
) {
  switch (field) {
    case "name":
      return values.name;
    case "date":
      return formatDate(values.date);
    case "observed":
      return values.observed ? formatDate(values.observed) : "None";
    case "regions":
      return regionsText(values.regions, regionNames);
  }
}

const same = (a: Values, b: Values, field: Field) =>
  field === "regions"
    ? [...a.regions].sort().join() === [...b.regions].sort().join()
    : a[field] === b[field];

/**
 * The fields where `holiday` differs from what the last Sync said of it,
 * `synced`, in Details' order, each with HolidayAPI's value as text: what
 * restoring it puts back. Regions are by name, from `regionNames`.
 */
export function syncedDifferences(
  holiday: Pick<Holiday, Field>,
  synced: Values,
  regionNames?: ReadonlyMap<string, string>,
): { field: Field; label: string; text: string }[] {
  return (Object.keys(fieldLabels) as Field[])
    .filter((field) => !same(holiday, synced, field))
    .map((field) => ({
      field,
      label: fieldLabels[field],
      text: fieldText(synced, field, regionNames),
    }));
}
