import { ownerChangeToast } from "@poc/ui/patterns/owner-change-dialog";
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

/**
 * What Worker's toasts say about a form submitted: what it did and the
 * Worker its `name` names, with what an owner's email change sent. Archiving asks
 * in a dialog, which shows its own failure.
 */
export function workerToasts(submitted: FormData): SubmissionMessages {
  const { done, failed } = verbsFor(submitted);
  const name = submitted.get("name");
  return {
    saved: `${done} ${name}${ownerChangeToast(submitted, "email")}`,
    failed: `Couldn’t ${failed} ${name}: something went wrong. Try again.`,
    refused: `You no longer have permission to ${failed} ${name}.`,
    failedIn: submitted.get("intent") === "archive" ? "dialog" : "toast",
  };
}

/** The same for a Note, whose form's `name` names the Worker it's about. */
export function noteToasts(submitted: FormData): SubmissionMessages {
  const name = submitted.get("name");
  return {
    saved: `Added the Note to ${name}`,
    failed: `Couldn’t add the Note to ${name}: something went wrong. Try again.`,
  };
}
