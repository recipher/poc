import { toastError } from "@poc/ui/components/sonner";
import { formatDate, isDate } from "@poc/ui/lib/date";
import { toastSubmission, type SubmissionMessages } from "@poc/ui/react-router";

/** "Closure on 24 Dec 2026", or a Holiday by its name where it has one. */
function dayIn(submitted: FormData) {
  const holiday = submitted.get("holiday");
  if (typeof holiday === "string") return holiday;
  const date = submitted.get("date");
  const kind = submitted.get("day") === "holiday" ? "Holiday" : "Closure";
  return typeof date === "string" && isDate(date)
    ? `${kind} on ${formatDate(date)}`
    : kind;
}

const dayVerbs: Record<string, { failed: string; done: string }> = {
  add: { failed: "add", done: "Added" },
  remove: { failed: "remove", done: "Removed" },
  restore: { failed: "restore", done: "Restored" },
};

const dayVerb = (submitted: FormData) =>
  dayVerbs[String(submitted.get("intent"))] ?? dayVerbs.remove!;

const dayFailure = (submitted: FormData) =>
  `Couldn’t ${dayVerb(submitted).failed} ${dayIn(submitted)}`;

const dayToasts = (submitted: FormData): SubmissionMessages => ({
  saved: `${dayVerb(submitted).done} ${dayIn(submitted)}`,
  failed: `${dayFailure(submitted)}: something went wrong. Try again.`,
});

/**
 * A tab's `clientAction`: says what it did once it's done, "Added Closure
 * on 24 Dec 2026", or keeps the tab as it was, with an error toast, if it
 * fails. A refusal says why.
 */
export async function toastPartyDay<T>(
  serverAction: () => Promise<T>,
  request: Request,
) {
  const submitted = await request.clone().formData();
  const written = await toastSubmission(serverAction, request, dayToasts);
  if (written && typeof written === "object" && "refused" in written) {
    toastError(`${dayFailure(submitted)}: ${String(written.refused)}`);
  }
  return written;
}
