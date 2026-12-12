import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries } from "@poc/ui/lib/countries";
import { isRegionOf } from "@poc/ui/lib/regions";
import { z } from "zod";

import { accountRoles, accountStatuses, plans } from "../../db/values.ts";
import {
  accountMessages as messages,
  emailPattern,
  memberMessages,
  mostNoteCharacters,
  mostSeats,
  noteMessages,
} from "../lib/account-checks";

const required = (message: string) =>
  z.string({ error: message }).trim().min(1, message);

/**
 * What a User submits to add or edit an Account, as the form sends it. The
 * action is the authority: it parses with this and returns its field errors.
 * Server only, so the browser gets no zod.
 */
export const accountInput = z
  .object({
    name: required(messages.name),
    /** The Owner: the User the Account belongs to, by email. */
    ownerEmail: required(messages.ownerEmail).regex(
      emailPattern,
      messages.validEmail,
    ),
    plan: z.enum(plans, { error: messages.plan }),
    status: z.enum(accountStatuses, { error: messages.status }),
    country: z.enum(countries, { error: messages.country }),
    /** Its Region within `country`, by code: none (`null`) when blank. */
    region: z
      .string({ error: messages.region })
      .trim()
      .optional()
      .transform((region) => region || null),
    customerSince: z.iso.date({ error: messages.customerSince }),
    seats: z
      .string({ error: messages.seats })
      .trim()
      .regex(/^\d+$/, messages.seats)
      .transform(Number)
      // `seats` is a Postgres `integer`.
      .pipe(z.number().max(mostSeats, messages.fewerSeats)),
  })
  .superRefine(
    ({ country, region }, ctx) => {
      if (region && !isRegionOf(country, region)) {
        ctx.addIssue({
          code: "custom",
          path: ["region"],
          message: messages.region,
        });
      }
    },
    // Whenever the country and Region are each fine, though another field
    // isn't, so it's said at once, as the form says it.
    {
      when: ({ issues }) =>
        issues.every(
          ({ path }) => !["country", "region"].includes(String(path?.[0])),
        ),
    },
  );

/** An Account's every field, parsed: what `addAccount` and `editAccount` take. */
export type AccountInput = z.output<typeof accountInput>;

/**
 * What a User submits to add a Note, as the form sends it: its text,
 * trimmed, not empty and at most `mostNoteCharacters` characters. Server
 * only, so the browser gets no zod.
 */
export const noteInput = z.object({
  text: z
    .string({ error: noteMessages.text })
    .trim()
    .min(1, noteMessages.text)
    .max(mostNoteCharacters, noteMessages.shorterText),
});

/** A Note's text, parsed: what `addNote` takes. */
export type NoteInput = z.output<typeof noteInput>;

/**
 * Account roles as a form sends them, joined by commas, each one of
 * `accountRoles`, at least `least` of them.
 */
const rolesOf = (least: number) =>
  z
    .string({ error: memberMessages.roles })
    .optional()
    .transform((roles) => (roles ?? "").split(",").filter(Boolean))
    .pipe(
      z
        .array(z.enum(accountRoles, { error: memberMessages.roles }))
        .min(least, memberMessages.roles),
    );

/**
 * What a User submits to add an Account member, as the form sends it: an
 * email, trimmed and lowercased, and at least one Account role, the roles
 * ticked joined by commas. The rules that need the Account (its Owner's
 * domain, the Owner, a member already) are `addMember`'s. Server only, so
 * the browser gets no zod.
 */
export const memberInput = z.object({
  email: required(memberMessages.email)
    .regex(emailPattern, memberMessages.validEmail)
    .transform((email) => email.toLowerCase()),
  roles: rolesOf(1),
});

/** An Account member to add, parsed: what `addMember` takes. */
export type MemberInput = z.output<typeof memberInput>;

/**
 * What a User submits to change an Account member's roles: their email,
 * and the roles they're to hold, which may be none, removing them.
 */
export const memberRolesInput = z.object({
  email: required(memberMessages.email).transform((email) =>
    email.toLowerCase(),
  ),
  roles: rolesOf(0),
});

/**
 * The first error for each invalid field among `fields`, the fields of the
 * schema `error` came from.
 */
export function fieldErrors<F extends string>(
  error: z.ZodError,
  fields: readonly F[],
): FieldErrors<F> {
  const errors: FieldErrors<F> = {};
  for (const issue of error.issues) {
    const field = fields.find((field) => field === issue.path[0]);
    if (field) errors[field] ??= issue.message;
  }
  return errors;
}
