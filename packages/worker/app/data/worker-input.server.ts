import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries } from "@poc/ui/lib/countries";
import { isRegionOf } from "@poc/ui/lib/regions";
import { z } from "zod";

import { workerStatuses } from "../../db/values.ts";
import {
  workerMessages as messages,
  mostNoteCharacters,
  noteMessages,
} from "../lib/worker-checks";

const required = (message: string) =>
  z.string({ error: message }).trim().min(1, message);

/**
 * What a User submits to add or edit a Worker, as the form sends it. The
 * action is the authority: it parses with this and returns its field errors.
 * Whether the email is taken is the database's to say. Server only, so the
 * browser gets no zod.
 */
export const workerInput = z
  .object({
    name: required(messages.name),
    role: required(messages.role),
    location: required(messages.location),
    status: z.enum(workerStatuses, { error: messages.status }),
    country: z.enum(countries, { error: messages.country }),
    /** Its Region within `country`, by code: none (`null`) when blank. */
    region: z
      .string({ error: messages.region })
      .trim()
      .optional()
      .transform((region) => region || null),
    email: z
      .string({ error: messages.email })
      .trim()
      .pipe(z.email({ error: messages.email })),
    startDate: z.iso.date({ error: messages.startDate }),
    // The day their Length of service counts from: "" for none, or nothing
    // to keep it as it is, as a form from before Service dates sends.
    // Whether it's before the Start date is the data's to say, too.
    serviceDate: z
      .string({ error: messages.serviceDate })
      .trim()
      .transform((date) => date || null)
      .pipe(z.iso.date({ error: messages.serviceDate }).nullable())
      .optional(),
    // Their last day employed: "" for none, or nothing to keep it as it is,
    // as a form from before Leaving dates sends. Whether it may be before
    // the Start date is the data's to say, as it knows which changed.
    leavingDate: z
      .string({ error: messages.leavingDate })
      .trim()
      .transform((date) => date || null)
      .pipe(z.iso.date({ error: messages.leavingDate }).nullable())
      .optional(),
    // The Account's id, or "" or nothing for none. Whether the Worker may work
    // for it is the data's to say, and whether the User may choose it, or
    // none, FGA's.
    accountId: z
      .string({ error: messages.accountId })
      .trim()
      .optional()
      .transform((id) => id || null),
    // The Pay group's id, "" for none, or nothing to keep it as it is, as
    // a form without the picker sends. Whether the Worker may be paid in
    // it is the data's to say, and whether the User may choose it, too.
    payGroupId: z
      .string()
      .trim()
      .transform((id) => id || null)
      .optional(),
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

/** A Worker's every field, parsed: what `addWorker` and `editWorker` take. */
export type WorkerInput = z.output<typeof workerInput>;

/** Each invalid field's first error, by field. */
export type WorkerErrors = Partial<Record<keyof WorkerInput, string>>;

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
