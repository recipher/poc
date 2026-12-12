import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries, isCountry } from "@poc/ui/lib/countries";
import { isDate } from "@poc/ui/lib/date";
import { isRegionOf } from "@poc/ui/lib/regions";

import { workerStatuses } from "../../db/values.ts";

/** What the Worker form says is wrong with a field. The server's schema says the same. */
export const workerMessages = {
  name: "Enter a name",
  role: "Enter a role",
  location: "Enter a location",
  status: "Choose a status",
  country: "Choose a country",
  region: "Choose one of the country’s regions",
  email: "Enter a valid email",
  startDate: "Choose a date",
  accountId: "Choose an account",
} as const;

/** The fields the Worker form submits, in its order. */
export const workerFields = [
  "name",
  "email",
  "country",
  "region",
  "location",
  "role",
  "status",
  "accountId",
  "payGroupId",
  "startDate",
] as const;
export type WorkerField = (typeof workerFields)[number];

// zod's `z.email()` pattern (`z.regexes.email`), as the browser gets no zod.
// `worker-checks.test.ts` checks they still agree.
const emailPattern =
  /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

const among = (list: readonly string[], value: string | undefined) =>
  list.includes(value ?? "");

/**
 * What's wrong with the Worker form's input, in the browser, before it's
 * sent: the same as the server's `workerInput` says, which stays the
 * authority. Whether an email is taken is only the server's to say. With
 * `accountRequired`, as for anyone but an Administrator, the Account must
 * be chosen, as the action requires.
 */
export function checkWorker(
  values: Record<string, string>,
  { accountRequired = false }: { accountRequired?: boolean } = {},
): FieldErrors<WorkerField> {
  const errors: FieldErrors<WorkerField> = {};
  const messages = workerMessages;
  for (const field of ["name", "role", "location"] as const)
    if (!values[field]?.trim()) errors[field] = messages[field];
  if (!among(workerStatuses, values.status)) errors.status = messages.status;
  if (!among(countries, values.country)) errors.country = messages.country;
  const region = values.region?.trim() ?? "";
  if (
    region &&
    isCountry(values.country) &&
    !isRegionOf(values.country, region)
  )
    errors.region = messages.region;
  if (!emailPattern.test(values.email?.trim() ?? ""))
    errors.email = messages.email;
  if (!isDate(values.startDate ?? "")) errors.startDate = messages.startDate;
  if (accountRequired && !values.accountId?.trim())
    errors.accountId = messages.accountId;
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
