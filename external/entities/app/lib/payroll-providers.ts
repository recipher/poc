import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries, countryName, type Country } from "@poc/ui/lib/countries";

import { regionMessage, wrongRegion } from "./region-checks";

export const payrollProviderKinds = ["internal", "external"] as const;
export type PayrollProviderKind = (typeof payrollProviderKinds)[number];

export const payrollProviderKindNames: Record<PayrollProviderKind, string> = {
  internal: "Internal",
  external: "External",
};

export const isPayrollProviderKind = (
  value: unknown,
): value is PayrollProviderKind =>
  payrollProviderKinds.includes(value as PayrollProviderKind);

export interface PayrollProvider {
  id: string;
  name: string;
  kind: PayrollProviderKind;
  country: Country;
  region: string | null;
  archived: boolean;
}

export const mostPayrollProviderNameCharacters = 100;

export const payrollProviderMessages = {
  name: "Enter a name",
  shorterName: `Keep the name to ${mostPayrollProviderNameCharacters} characters or fewer`,
  kind: "Choose internal or external",
  country: "Choose a country",
  region: regionMessage,
} as const;

/**
 * Why a Payroll provider's name is refused: `holder` already has it in
 * `country`, ignoring case.
 */
export function payrollProviderNameTaken(
  holder: { name: string; archived: boolean },
  country: Country,
) {
  return `There’s already a payroll provider called ${holder.name} in ${countryName(country)}${holder.archived ? " (archived)" : ""}`;
}

/**
 * Why a Payroll provider's kind can't change: it has `members` members, whose
 * emails are at the domains that kind asks for (ADR 0110).
 */
export function payrollProviderHasMembers(members: number) {
  return `Remove its ${members === 1 ? "member" : `${members} members`} before changing its kind`;
}

export const payrollProviderFields = [
  "payrollProviderName",
  "kind",
  "country",
  "region",
] as const;
export type PayrollProviderField = (typeof payrollProviderFields)[number];

export function checkPayrollProvider(
  values: Record<string, string>,
): FieldErrors<PayrollProviderField> {
  const errors: FieldErrors<PayrollProviderField> = {};
  const messages = payrollProviderMessages;
  const name = values.payrollProviderName?.trim() ?? "";
  if (!name) errors.payrollProviderName = messages.name;
  else if (name.length > mostPayrollProviderNameCharacters) {
    errors.payrollProviderName = messages.shorterName;
  }
  if (!isPayrollProviderKind(values.kind)) errors.kind = messages.kind;
  if (!countries.includes(values.country as never)) {
    errors.country = messages.country;
  }
  if (wrongRegion(values)) errors.region = messages.region;
  return errors;
}
