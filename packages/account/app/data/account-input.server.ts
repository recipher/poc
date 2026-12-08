import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import { accountStatuses, plans } from "../../db/values.ts";
import {
  accountMessages as messages,
  emailPattern,
  mostSeats,
} from "../lib/account-checks";

const required = (message: string) =>
  z.string({ error: message }).trim().min(1, message);

/**
 * What a User submits to add or edit an Account, as the form sends it. The
 * action is the authority: it parses with this and returns its field errors.
 * Server only, so the browser gets no zod.
 */
export const accountInput = z.object({
  name: required(messages.name),
  /** The Owner: the User the Account belongs to, by email. */
  ownerEmail: required(messages.ownerEmail).regex(
    emailPattern,
    messages.validEmail,
  ),
  plan: z.enum(plans, { error: messages.plan }),
  status: z.enum(accountStatuses, { error: messages.status }),
  country: z.enum(countries, { error: messages.country }),
  customerSince: z.iso.date({ error: messages.customerSince }),
  seats: z
    .string({ error: messages.seats })
    .trim()
    .regex(/^\d+$/, messages.seats)
    .transform(Number)
    // `seats` is a Postgres `integer`.
    .pipe(z.number().max(mostSeats, messages.fewerSeats)),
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
