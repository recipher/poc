import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries, isCountry } from "@poc/ui/lib/countries";
import { isDate } from "@poc/ui/lib/date";
import { isRegionOf } from "@poc/ui/lib/regions";

import { accountRoles, accountStatuses, plans } from "../../db/values.ts";

export const accountMessages = {
  name: "Enter a name",
  ownerEmail: "Enter the owner's email",
  validEmail: "Enter a valid email",
  plan: "Choose a plan",
  status: "Choose a status",
  country: "Choose a country",
  region: "Choose one of the country’s regions",
  customerSince: "Choose a date",
  seats: "Enter a whole number of 0 or more",
  fewerSeats: "Enter a smaller number",
} as const;

export const accountFields = [
  "name",
  "ownerEmail",
  "country",
  "region",
  "customerSince",
  "plan",
  "status",
  "seats",
] as const;
export type AccountField = (typeof accountFields)[number];

/**
 * Enough of an email address to be worth sending to Auth0: the same check
 * Access makes on an invite's email.
 */
export const emailPattern = /^[^\s@]+@[^\s@]+$/;

/** The most `accounts.seats`, a Postgres `integer`, holds. */
export const mostSeats = 2_147_483_647;

const among = (list: readonly string[], value: string | undefined) =>
  list.includes(value ?? "");

export function checkAccount(
  values: Record<string, string>,
): FieldErrors<AccountField> {
  const errors: FieldErrors<AccountField> = {};
  const messages = accountMessages;
  if (!values.name?.trim()) errors.name = messages.name;
  const email = values.ownerEmail?.trim() ?? "";
  if (!email) errors.ownerEmail = messages.ownerEmail;
  else if (!emailPattern.test(email)) errors.ownerEmail = messages.validEmail;
  if (!among(plans, values.plan)) errors.plan = messages.plan;
  if (!among(accountStatuses, values.status)) errors.status = messages.status;
  if (!among(countries, values.country)) errors.country = messages.country;
  const region = values.region?.trim() ?? "";
  if (
    region &&
    isCountry(values.country) &&
    !isRegionOf(values.country, region)
  )
    errors.region = messages.region;
  if (!isDate(values.customerSince ?? ""))
    errors.customerSince = messages.customerSince;
  const seats = values.seats?.trim() ?? "";
  if (!/^\d+$/.test(seats)) errors.seats = messages.seats;
  else if (Number(seats) > mostSeats) errors.seats = messages.fewerSeats;
  return errors;
}

export const memberMessages = {
  email: "Enter the Account member’s email",
  validEmail: "Enter a valid email",
  roles: "Choose at least one role",
} as const;

export const memberRefusals = {
  otherDomain: (domain: string) =>
    `Enter an email on the owner’s domain, ${domain}`,
  owner: "They’re the account’s owner",
  alreadyMember: "They’re already an Account member",
  coversAccount:
    "Someone in an Account team that covers this account can only be given a role by its owner or an Administrator",
} as const;

export const accountRoleLabels = {
  payroll_manager: "Payroll manager",
  workforce_manager: "Workforce manager",
  hr_manager: "HR manager",
} as const satisfies Record<(typeof accountRoles)[number], string>;

export const memberFields = ["email", "roles"] as const;
export type MemberField = (typeof memberFields)[number];

export function checkMember(
  values: Record<string, string>,
): FieldErrors<MemberField> {
  const errors: FieldErrors<MemberField> = {};
  const email = values.email?.trim() ?? "";
  if (!email) errors.email = memberMessages.email;
  else if (!emailPattern.test(email)) errors.email = memberMessages.validEmail;
  const roles = (values.roles ?? "").split(",").filter(Boolean);
  if (!roles.some((role) => among(accountRoles, role))) {
    errors.roles = memberMessages.roles;
  }
  return errors;
}

export const mostNoteCharacters = 2_000;

export const noteMessages = {
  text: "Enter a note",
  shorterText: `Keep the note to ${mostNoteCharacters.toLocaleString("en-GB")} characters or fewer`,
} as const;

export const noteFields = ["text"] as const;
export type NoteField = (typeof noteFields)[number];

export function checkNote(
  values: Record<string, string>,
): FieldErrors<NoteField> {
  const text = values.text?.trim() ?? "";
  if (!text) return { text: noteMessages.text };
  if (text.length > mostNoteCharacters) {
    return { text: noteMessages.shorterText };
  }
  return {};
}
