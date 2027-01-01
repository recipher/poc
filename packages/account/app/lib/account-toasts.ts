import { ownerChangeToast } from "@poc/ui/patterns/owner-change-dialog";
import { formatDate, isDate } from "@poc/ui/lib/date";
import type { SubmissionMessages } from "@poc/ui/react-router";

const verbs = {
  save: { failed: "save", done: "Saved" },
  archive: { failed: "archive", done: "Archived" },
  restore: { failed: "restore", done: "Restored" },
};

function verbsFor(submitted: FormData) {
  const intent = submitted.get("intent");
  return intent === "archive" || intent === "restore"
    ? verbs[intent]
    : verbs.save;
}

const wentWrong = "something went wrong. Try again.";

/**
 * What Account's toasts say about a form submitted: what it did and the
 * Account its `name` names, with what an Owner email's change sent. Archiving
 * asks in a dialog, which shows its own failure.
 */
export function accountToasts(submitted: FormData): SubmissionMessages {
  const { done, failed } = verbsFor(submitted);
  const name = submitted.get("name");
  return {
    saved: `${done} ${name}${ownerChangeToast(submitted, "ownerEmail")}`,
    failed: `Couldn’t ${failed} ${name}: ${wentWrong}`,
    refused: `You no longer have permission to ${failed} ${name}.`,
    failedIn: submitted.get("intent") === "archive" ? "dialog" : "toast",
  };
}

/** The same for a Note, whose form's `name` names the Account it's about. */
export function noteToasts(submitted: FormData): SubmissionMessages {
  const name = submitted.get("name");
  return {
    saved: `Added the Note to ${name}`,
    failed: `Couldn’t add the Note to ${name}: ${wentWrong}`,
  };
}

/** What an Account member's form did, or couldn't do. */
function memberSaying(submitted: FormData) {
  const email = submitted.get("email");
  switch (submitted.get("intent")) {
    case "add":
      return {
        done: `Added ${email}`,
        failed: `Couldn’t add ${email} to ${submitted.get("name")}`,
      };
    case "roles":
      return {
        done: `Saved ${email}’s roles`,
        failed: `Couldn’t change ${email}’s roles`,
      };
    default:
      return {
        done: `Removed ${email}`,
        failed: `Couldn’t remove ${email}`,
      };
  }
}

/** What an Account member's form couldn't do, for the start of an error toast. */
export const memberFailure = (submitted: FormData) =>
  memberSaying(submitted).failed;

/** The same for an Account member. Removing one asks in a dialog. */
export function memberToasts(submitted: FormData): SubmissionMessages {
  const { done, failed } = memberSaying(submitted);
  return {
    saved: done,
    failed: `${failed}: ${wentWrong}`,
    refused: "You no longer have permission to change this Account’s members.",
    failedIn: submitted.get("intent") === "remove" ? "dialog" : "toast",
  };
}

/** "Closure on 24 Dec 2026", or a Holiday by its name where it has one. */
function dayOf(submitted: FormData) {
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

/** What a Closure's or Holiday's form couldn't do, for the start of an error toast. */
export const dayFailure = (submitted: FormData) =>
  `Couldn’t ${dayVerb(submitted).failed} ${dayOf(submitted)}`;

/** The same for a Closure or Holiday on the Holidays tab. */
export function dayToasts(submitted: FormData): SubmissionMessages {
  return {
    saved: `${dayVerb(submitted).done} ${dayOf(submitted)}`,
    failed: `${dayFailure(submitted)}: ${wentWrong}`,
  };
}
