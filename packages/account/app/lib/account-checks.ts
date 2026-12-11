import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries, isCountry } from "@poc/ui/lib/countries";
import { isDate } from "@poc/ui/lib/date";
import { isRegionOf } from "@poc/ui/lib/regions";

import { accountStatuses, plans } from "../../db/values.ts";

/** What the Account form says is wrong with a field. The server's schema says the same. */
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

/** The fields the Account form submits, in its order. */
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

/**
 * What's wrong with the Account form's input, in the browser, before it's
 * sent: the same as the server's `accountInput` says, which stays the
 * authority.
 */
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

/** The most characters a Note holds, once trimmed. */
export const mostNoteCharacters = 2_000;

/** What the Note form says is wrong with its text. The server's schema says the same. */
export const noteMessages = {
  text: "Enter a note",
  shorterText: `Keep the note to ${mostNoteCharacters.toLocaleString("en-GB")} characters or fewer`,
} as const;

/** The fields the Note form submits. */
export const noteFields = ["text"] as const;
export type NoteField = (typeof noteFields)[number];

/**
 * What's wrong with the Note form's input, in the browser, before it's
 * sent: the same as the server's `noteInput` says, which stays the
 * authority.
 */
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
