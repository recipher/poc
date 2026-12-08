import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries } from "@poc/ui/lib/countries";

import { workerStatuses } from "../../db/values.ts";

/** What the Worker form says is wrong with a field. The server's schema says the same. */
export const workerMessages = {
  name: "Enter a name",
  role: "Enter a role",
  location: "Enter a location",
  status: "Choose a status",
  country: "Choose a country",
  email: "Enter a valid email",
  startDate: "Enter a real date",
} as const;

/** The fields the Worker form submits, in its order. */
export const workerFields = [
  "name",
  "email",
  "country",
  "location",
  "role",
  "status",
  "accountId",
  "startDate",
] as const;
export type WorkerField = (typeof workerFields)[number];

// zod's `z.email()` pattern (`z.regexes.email`), as the browser gets no zod.
// `worker-checks.test.ts` checks they still agree.
const emailPattern =
  /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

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
 * What's wrong with the Worker form's input, in the browser, before it's
 * sent: the same as the server's `workerInput` says, which stays the
 * authority. Whether an email is taken is only the server's to say.
 */
export function checkWorker(
  values: Record<string, string>,
): FieldErrors<WorkerField> {
  const errors: FieldErrors<WorkerField> = {};
  for (const field of ["name", "role", "location"] as const)
    if (!values[field]?.trim()) errors[field] = workerMessages[field];
  if (!among(workerStatuses, values.status))
    errors.status = workerMessages.status;
  if (!among(countries, values.country))
    errors.country = workerMessages.country;
  if (!emailPattern.test(values.email?.trim() ?? ""))
    errors.email = workerMessages.email;
  if (!isDate(values.startDate ?? ""))
    errors.startDate = workerMessages.startDate;
  return errors;
}
