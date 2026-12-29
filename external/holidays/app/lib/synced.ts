import { formatDate } from "@poc/ui/lib/date";

import type { Holiday, SyncedValues } from "../data/holidays.server";
import { regionsText, sameRegions } from "./regions";

export type Field = "name" | "date" | "observed" | "regions";

export const fieldLabels: Record<Field, string> = {
  name: "Name",
  date: "Date",
  observed: "Observed date",
  regions: "Regions",
};

type Values = Pick<SyncedValues, Field>;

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
    ? sameRegions(a.regions, b.regions)
    : a[field] === b[field];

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
