import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import { workerStatuses } from "../../db/values.ts";
import { workerMessages as messages } from "../lib/worker-checks";

const required = (message: string) =>
  z.string({ error: message }).trim().min(1, message);

/**
 * What a User submits to add or edit a Worker, as the form sends it. The
 * action is the authority: it parses with this and returns its field errors.
 * Whether the email is taken is the database's to say. Server only, so the
 * browser gets no zod.
 */
export const workerInput = z.object({
  name: required(messages.name),
  role: required(messages.role),
  location: required(messages.location),
  status: z.enum(workerStatuses, { error: messages.status }),
  country: z.enum(countries, { error: messages.country }),
  email: z
    .string({ error: messages.email })
    .trim()
    .pipe(z.email({ error: messages.email })),
  startDate: z.iso.date({ error: messages.startDate }),
  // The Account's id, or "" or nothing for none. Whether the Worker may work
  // for it is the data's to say, and whether the User may choose it, or
  // none, FGA's.
  accountId: z
    .string({ error: messages.accountId })
    .trim()
    .optional()
    .transform((id) => id || null),
});

/** A Worker's every field, parsed: what `addWorker` and `editWorker` take. */
export type WorkerInput = z.output<typeof workerInput>;

/** Each invalid field's first error, by field. */
export type WorkerErrors = Partial<Record<keyof WorkerInput, string>>;

/** The first error for each invalid field. */
export function fieldErrors(error: z.ZodError): WorkerErrors {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0]);
    errors[field] ??= issue.message;
  }
  return errors;
}

/** The most a Note may hold, once trimmed. */
export const noteMaxLength = 2000;

/** What the Notes form says is wrong with a Note's text. */
export const noteMessages = {
  blank: "Enter a note",
  tooLong: `Keep the note to ${noteMaxLength.toLocaleString("en-GB")} characters or fewer`,
} as const;

/**
 * What a User submits to add a Note to a Worker: its text, trimmed, not
 * blank and at most `noteMaxLength` characters. The action parses with this
 * and returns its field errors. Server only, so the browser gets no zod.
 */
export const noteInput = z.object({
  text: z
    .string({ error: noteMessages.blank })
    .trim()
    .min(1, noteMessages.blank)
    .max(noteMaxLength, noteMessages.tooLong),
});

/** A Note's text, parsed: what `addNote` takes. */
export type NoteInput = z.output<typeof noteInput>;

/** The Notes form's error, if its text is invalid. */
export type NoteErrors = Partial<Record<keyof NoteInput, string>>;

/** The Note's first error. */
export function noteErrors(error: z.ZodError<NoteInput>): NoteErrors {
  return { text: error.issues[0]?.message ?? noteMessages.blank };
}
