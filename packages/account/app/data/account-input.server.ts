import { mostNoteCharacters, noteMessages } from "@poc/ui/lib/note";
import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries } from "@poc/ui/lib/countries";
import { isRegionOf } from "@poc/ui/lib/regions";
import { z } from "zod";

import { accountRoles, accountStatuses, plans } from "../../db/values.ts";
import {
  accountMessages as messages,
  emailPattern,
  memberMessages,
  mostSeats,
} from "../lib/account-checks";

const required = (message: string) =>
  z.string({ error: message }).trim().min(1, message);

/** Server-only so zod stays out of the browser bundle. */
export const accountInput = z
  .object({
    name: required(messages.name),
    ownerEmail: required(messages.ownerEmail).regex(
      emailPattern,
      messages.validEmail,
    ),
    plan: z.enum(plans, { error: messages.plan }),
    status: z.enum(accountStatuses, { error: messages.status }),
    country: z.enum(countries, { error: messages.country }),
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

export type AccountInput = z.output<typeof accountInput>;

export const noteInput = z.object({
  text: z
    .string({ error: noteMessages.text })
    .trim()
    .min(1, noteMessages.text)
    .max(mostNoteCharacters, noteMessages.shorterText),
});

export type NoteInput = z.output<typeof noteInput>;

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

export const memberInput = z.object({
  email: required(memberMessages.email)
    .regex(emailPattern, memberMessages.validEmail)
    .transform((email) => email.toLowerCase()),
  roles: rolesOf(1),
});

export type MemberInput = z.output<typeof memberInput>;

export const memberRolesInput = z.object({
  email: required(memberMessages.email).transform((email) =>
    email.toLowerCase(),
  ),
  roles: rolesOf(0),
});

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
