import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import { accountStatuses, plans } from "../../db/values.ts";

const required = (message: string) =>
  z.string({ error: message }).trim().min(1, message);

/**
 * Enough of an email address to be worth sending to Auth0: the same check
 * Access makes on an invite's email.
 */
const emailPattern = /^[^\s@]+@[^\s@]+$/;

const wholeNumber = "Enter a whole number of 0 or more";

/**
 * What a User submits to add or edit an Account, as the form sends it. The
 * action is the authority: it parses with this and returns its field errors.
 * Server only, so the browser gets no zod.
 */
export const accountInput = z.object({
  name: required("Enter a name"),
  /** The Owner: the User the Account belongs to, by email. */
  ownerEmail: required("Enter the owner's email").regex(
    emailPattern,
    "Enter a valid email",
  ),
  plan: z.enum(plans, { error: "Choose a plan" }),
  status: z.enum(accountStatuses, { error: "Choose a status" }),
  country: z.enum(countries, { error: "Choose a country" }),
  customerSince: z.iso.date({ error: "Enter a real date" }),
  seats: z
    .string({ error: wholeNumber })
    .trim()
    .regex(/^\d+$/, wholeNumber)
    .transform(Number)
    // `seats` is a Postgres `integer`.
    .pipe(z.number().max(2_147_483_647, "Enter a smaller number")),
});

/** An Account's every field, parsed: what `addAccount` and `editAccount` take. */
export type AccountInput = z.output<typeof accountInput>;

/** Each invalid field's first error, by field. */
export type AccountErrors = Partial<Record<keyof AccountInput, string>>;

/** The first error for each invalid field. */
export function fieldErrors(error: z.ZodError): AccountErrors {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0]);
    errors[field] ??= issue.message;
  }
  return errors;
}
