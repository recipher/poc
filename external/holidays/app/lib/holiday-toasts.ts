import type { SubmissionMessages } from "@poc/ui/react-router";

const verbs = {
  save: { failed: "save", done: "Saved" },
  add: { failed: "add", done: "Added" },
  remove: { failed: "remove", done: "Removed" },
  restore: { failed: "restore", done: "Restored" },
};

function verbsFor(submitted: FormData) {
  const intent = submitted.get("intent");
  return intent === "add" || intent === "remove" || intent === "restore"
    ? verbs[intent]
    : verbs.save;
}

/** The hidden field a dialog's form has, as its failure shows in the dialog. */
export const askedField = "asked";

/** What a Holiday's toasts say: what its form did, and the `name` it gives. */
export function holidayToasts(submitted: FormData): SubmissionMessages {
  const { done, failed } = verbsFor(submitted);
  const name = submitted.get("name");
  return {
    saved: `${done} ${name}`,
    failed: `Couldn’t ${failed} ${name}: something went wrong. Try again.`,
    failedIn: submitted.has(askedField) ? "dialog" : "toast",
  };
}

/**
 * Why a write to a Holiday read-only since the page loaded wasn't made, by
 * what made it so, for after "Couldn’t save Plough Monday: ".
 */
export const refusals = {
  removed: "it was Removed by someone else",
  dropped: "Sync Dropped it",
};
