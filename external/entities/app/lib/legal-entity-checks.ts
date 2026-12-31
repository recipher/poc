import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries, countryName, type Country } from "@poc/ui/lib/countries";

import { regionMessage, wrongRegion } from "./region-checks";

export const mostLegalNameCharacters = 200;

export const mostRegistrationNumberCharacters = 50;

export const legalEntityMessages = {
  belongsTo: "Choose who it belongs to",
  legalName: "Enter a legal name",
  shorterLegalName: `Keep the legal name to ${mostLegalNameCharacters} characters or fewer`,
  country: "Choose a country",
  region: regionMessage,
  payrollProvider: "Choose a payroll provider",
  operationsTeam: "Choose an operations team",
  shorterRegistrationNumber: `Keep the registration number to ${mostRegistrationNumberCharacters} characters or fewer`,
} as const;

/**
 * Why a registration number can't be saved: `holder` already has it in
 * `country`. Leave `holder` out for a User who may not see which that is.
 */
export function registrationNumberTaken(
  holder: { legalName: string; archived: boolean } | undefined,
  country: Country,
) {
  if (!holder) {
    return `Another legal entity already has this registration number in ${countryName(country)}`;
  }
  return `${holder.legalName} already has this registration number in ${countryName(country)}${holder.archived ? " (archived)" : ""}`;
}

/** The fields the Legal Entity form submits, in its order. */
export const legalEntityFields = [
  "belongsTo",
  "legalName",
  "country",
  "region",
  "payrollProviderId",
  "operationsTeamId",
  "registrationNumber",
] as const;
export type LegalEntityField = (typeof legalEntityFields)[number];

/**
 * What's wrong with the Legal Entity form's input, in the browser, before
 * it's sent: the same as the server's `legalEntityInput` says, which stays
 * the authority.
 */
export function checkLegalEntity(
  values: Record<string, string>,
): FieldErrors<LegalEntityField> {
  const errors: FieldErrors<LegalEntityField> = {};
  const messages = legalEntityMessages;
  if (!values.belongsTo?.trim()) errors.belongsTo = messages.belongsTo;
  const legalName = values.legalName?.trim() ?? "";
  if (!legalName) errors.legalName = messages.legalName;
  else if (legalName.length > mostLegalNameCharacters) {
    errors.legalName = messages.shorterLegalName;
  }
  if (!countries.includes(values.country as never)) {
    errors.country = messages.country;
  }
  if (wrongRegion(values)) errors.region = messages.region;
  if (!values.payrollProviderId?.trim()) {
    errors.payrollProviderId = messages.payrollProvider;
  }
  if (!values.operationsTeamId?.trim()) {
    errors.operationsTeamId = messages.operationsTeam;
  }
  const registrationNumber = values.registrationNumber?.trim() ?? "";
  if (registrationNumber.length > mostRegistrationNumberCharacters) {
    errors.registrationNumber = messages.shorterRegistrationNumber;
  }
  return errors;
}
