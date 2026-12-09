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
