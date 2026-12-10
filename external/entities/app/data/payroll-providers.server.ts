import type { PayrollProvider } from "../lib/payroll-providers.ts";

/** A Payroll provider's columns, as the pages show them. */
export const payrollProviderColumns = [
  "id",
  "name",
  "kind",
  "country",
  "archived",
] as const;

/**
 * The fields a Payroll provider's Changes hold, record kind
 * `payroll-provider`: its name, kind, Country and Archived, beside the id
 * and version `addChange` keeps apart.
 */
export function payrollProviderChangeFields({
  id,
  version,
  name,
  kind,
  country,
  archived,
}: PayrollProvider & { version: number }) {
  return { id, version, name, kind, country, archived };
}
