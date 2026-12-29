import type { Country } from "@poc/ui/lib/countries";

export interface LegalEntityUser {
  id: string;
  legalName: string;
  country: Country;
  archived: boolean;
}
