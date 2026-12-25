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
  serviceDate: "Choose a date, or leave it blank",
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
  "serviceDate",
  "leavingDate",
] as const;
export type WorkerField = (typeof workerFields)[number];

// zod's `z.email()` pattern (`z.regexes.email`), as the browser gets no zod.
// `worker-checks.test.ts` checks they still agree.
const emailPattern =
  /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

const among = (list: readonly string[], value: string | undefined) =>
  list.includes(value ?? "");

/**
 * Why a Worker's dates are refused: the Start date moved past the Leaving
 * date or not after the Service date, the Leaving date set before the Start
 * date, or the Service date set on or after it.
 */
export type DatesOutOfOrder =
  | "startAfterLeaving"
  | "leavingBeforeStart"
  | "startNotAfterService"
  | "serviceNotBeforeStart";

/** What the Worker form says of dates out of order, by why, on the field changed. */
export const datesMessages = {
  startAfterLeaving: {
    startDate: "Choose a date on or before their leaving date",
  },
  leavingBeforeStart: {
    leavingDate: "Choose a date on or after their start date",
  },
  startNotAfterService: {
    startDate: "Choose a date after their service date",
  },
  serviceNotBeforeStart: {
    serviceDate: "Choose a date before their start date",
  },
} as const satisfies Record<DatesOutOfOrder, FieldErrors<WorkerField>>;

/** Whether `failure` is one of dates out of order, which `datesMessages` words. */
export const isDatesOutOfOrder = (
  failure: string,
): failure is DatesOutOfOrder => Object.hasOwn(datesMessages, failure);

/** A Worker's Start date, and Service date and Leaving date, if any, as ISO dates. */
export interface WorkerDates {
  startDate: string;
  serviceDate: string | null;
  leavingDate: string | null;
}

/**
 * Why to refuse `dates`, if they put the Leaving date before the Start date
 * or the Service date on or after it: one reason for each pair out of order,
 * naming the field being changed from `saved`, the Worker's dates as they
 * are, or the optional date for a new Worker, or when both change. Dates out
 * of order that the User didn't change aren't refused, so an edit of other
 * fields still saves. Both must be dates, and the optional one set, for them
 * to be out of order. The data says the same as it saves (`editWorker`,
 * `addWorker`), the authority.
 */
export function datesOutOfOrder(
  { startDate, serviceDate, leavingDate }: WorkerDates,
  saved?: WorkerDates,
): DatesOutOfOrder[] {
  if (!isDate(startDate)) return [];
  const reasons: DatesOutOfOrder[] = [];
  const startChanged = saved && startDate !== saved.startDate;
  if (leavingDate && isDate(leavingDate) && leavingDate < startDate) {
    if (!saved || leavingDate !== saved.leavingDate)
      reasons.push("leavingBeforeStart");
    else if (startChanged) reasons.push("startAfterLeaving");
  }
  if (serviceDate && isDate(serviceDate) && serviceDate >= startDate) {
    if (!saved || serviceDate !== saved.serviceDate)
      reasons.push("serviceNotBeforeStart");
    else if (startChanged) reasons.push("startNotAfterService");
  }
  return reasons;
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
  const serviceDate = values.serviceDate?.trim() || null;
  if (serviceDate && !isDate(serviceDate))
    errors.serviceDate = messages.serviceDate;
  const leavingDate = values.leavingDate?.trim() || null;
  if (leavingDate && !isDate(leavingDate))
    errors.leavingDate = messages.leavingDate;
  for (const reason of datesOutOfOrder(
    { startDate: values.startDate ?? "", serviceDate, leavingDate },
    saved,
  ))
    Object.assign(errors, datesMessages[reason]);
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
