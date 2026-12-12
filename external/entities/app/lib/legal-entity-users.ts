import type { Country } from "@poc/ui/lib/countries";

/**
 * A Legal Entity, as the Used by tab of a record it uses names it: a
 * Payroll provider's or an Operations team's.
 */
export interface LegalEntityUser {
  id: string;
  legalName: string;
  /** For its flag. */
  country: Country;
  archived: boolean;
}
