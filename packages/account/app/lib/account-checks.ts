import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries } from "@poc/ui/lib/countries";

import { accountStatuses, plans } from "../../db/values.ts";

/** What the Account form says is wrong with a field. The server's schema says the same. */
export const accountMessages = {
  name: "Enter a name",
  ownerEmail: "Enter the owner's email",
  validEmail: "Enter a valid email",
  plan: "Choose a plan",
  status: "Choose a status",
  country: "Choose a country",
  customerSince: "Enter a real date",
  seats: "Enter a whole number of 0 or more",
  fewerSeats: "Enter a smaller number",
} as const;

/** The fields the Account form submits, in its order. */
export const accountFields = [
  "name",
  "ownerEmail",
  "country",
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

/** A real calendar date, as `YYYY-MM-DD`. */
function isDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(value)
  );
}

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
  const says = accountMessages;
  if (!values.name?.trim()) errors.name = says.name;
  const email = values.ownerEmail?.trim() ?? "";
  if (!email) errors.ownerEmail = says.ownerEmail;
  else if (!emailPattern.test(email)) errors.ownerEmail = says.validEmail;
  if (!among(plans, values.plan)) errors.plan = says.plan;
  if (!among(accountStatuses, values.status)) errors.status = says.status;
  if (!among(countries, values.country)) errors.country = says.country;
  if (!isDate(values.customerSince ?? ""))
    errors.customerSince = says.customerSince;
  const seats = values.seats?.trim() ?? "";
  if (!/^\d+$/.test(seats)) errors.seats = says.seats;
  else if (Number(seats) > mostSeats) errors.seats = says.fewerSeats;
  return errors;
}
