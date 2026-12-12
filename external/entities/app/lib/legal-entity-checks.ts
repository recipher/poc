import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries, countryName, type Country } from "@poc/ui/lib/countries";

import { regionMessage, wrongRegion } from "./region-checks";

/** The most characters a legal name holds, once trimmed. */
export const mostLegalNameCharacters = 200;

/** The most characters a registration number holds, once trimmed. */
export const mostRegistrationNumberCharacters = 50;

/**
 * What the Legal Entity form says is wrong with a field. The server's schema
 * says the same.
 */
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
 * `country`.
 */
export function registrationNumberTaken(
  holder: { legalName: string; archived: boolean },
  country: Country,
) {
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
