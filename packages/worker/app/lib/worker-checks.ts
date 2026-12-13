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
  leavingDate: "Choose a date, or leave it blank",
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
  "leavingDate",
] as const;
export type WorkerField = (typeof workerFields)[number];

// zod's `z.email()` pattern (`z.regexes.email`), as the browser gets no zod.
// `worker-checks.test.ts` checks they still agree.
const emailPattern =
  /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

const among = (list: readonly string[], value: string | undefined) =>
  list.includes(value ?? "");

/** What the Worker form says when its dates are out of order, by the field changed. */
export const datesMessages = {
  startDate: "Choose a date on or before their leaving date",
  leavingDate: "Choose a date on or after their start date",
} as const;

/** A Worker's Start date and Leaving date, if any, as ISO dates. */
export interface WorkerDates {
  startDate: string;
  leavingDate: string | null;
}

/**
 * Which field to refuse, if any, when `dates` put the Leaving date before
 * the Start date: the field being changed from `saved`, the Worker's dates
 * as they are, or the Leaving date for a new Worker, or when both change.
 * Dates out of order that the User didn't change aren't refused, so an
 * edit of other fields still saves. Both must be dates, and the Leaving
 * date set, for them to be out of order. The data says the same as it
 * saves (`editWorker`, `addWorker`), the authority.
 */
export function datesOutOfOrder(
  { startDate, leavingDate }: WorkerDates,
  saved?: WorkerDates,
): keyof WorkerDates | undefined {
  if (!leavingDate || !isDate(startDate) || !isDate(leavingDate)) return;
  if (leavingDate >= startDate) return;
  if (!saved || leavingDate !== saved.leavingDate) return "leavingDate";
  if (startDate !== saved.startDate) return "startDate";
}

/**
 * What's wrong with the Worker form's input, in the browser, before it's
 * sent: the same as the server's `workerInput` says, which stays the
 * authority. Whether an email is taken is only the server's to say. With
 * `accountRequired`, as for anyone but an Administrator, the Account must
 * be chosen, as the action requires. Dates out of order are refused on the
 * field changed from `saved`, the edited Worker's (`datesOutOfOrder`).
 */
export function checkWorker(
  values: Record<string, string>,
  {
    accountRequired = false,
    saved,
  }: { accountRequired?: boolean; saved?: WorkerDates } = {},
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
  const leavingDate = values.leavingDate?.trim() || null;
  if (leavingDate && !isDate(leavingDate))
    errors.leavingDate = messages.leavingDate;
  const outOfOrder = datesOutOfOrder(
    { startDate: values.startDate ?? "", leavingDate },
    saved,
  );
  if (outOfOrder) errors[outOfOrder] = datesMessages[outOfOrder];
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
