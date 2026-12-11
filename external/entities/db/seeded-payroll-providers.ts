import type { PayrollProvider } from "../app/lib/payroll-providers.ts";

/** A seeded Payroll provider: open, so it has no `archived`. */
export type SeededPayrollProvider = Omit<PayrollProvider, "archived">;

/**
 * Entities' 5 seeded Payroll providers, with fixed ULIDs, none Archived:
 * Recipher's own two, Internal, in GB and NL, and three invented External
 * ones, in GB, IE and DE.
 */
export const seededPayrollProviders: SeededPayrollProvider[] = [
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PP001",
    name: "Recipher Payroll",
    kind: "internal",
    country: "GB",
    region: "GB-ENG",
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PP002",
    name: "Recipher Payroll NL",
    kind: "internal",
    country: "NL",
    region: "NL-NH",
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PP003",
    name: "Northgate Payroll Services",
    kind: "external",
    country: "GB",
    region: "GB-SCT",
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PP004",
    name: "Liffey Payroll Bureau",
    kind: "external",
    country: "IE",
    region: "IE-L",
  },
  {
    id: "01KJ4M8Z2B3W5Q6R7T8V9PP005",
    name: "Lohnwerk GmbH",
    kind: "external",
    country: "DE",
    region: "DE-BY",
  },
];
