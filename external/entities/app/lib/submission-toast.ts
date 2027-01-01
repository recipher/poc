import {
  leaveUnsaved,
  toastSubmission as toastSaying,
} from "@poc/ui/react-router";

import { isArchivedMeanwhile } from "./record-toasts";

// For Pay groups, Supplementary cycles and Schedules, whose dialogs
// close as they're sent, so each failure is a toast. `record-toasts.ts` has the rest.

interface Verbs {
  failed: string;
  done: (name: string, submitted: FormData) => string;
}

const verbs = {
  save: { failed: "save", done: (name) => `Saved ${name}` },
  add: { failed: "save", done: (name) => `Added ${name}` },
  archive: { failed: "archive", done: (name) => `Archived ${name}` },
  restore: { failed: "restore", done: (name) => `Restored ${name}` },
  // Approving submits each chosen Draft as `draft`.
  approve: {
    failed: "approve Schedules for",
    done: (name, submitted) => {
      const count = submitted.getAll("draft").length;
      return `Approved ${count} ${count === 1 ? "Schedule" : "Schedules"} for ${name}`;
    },
  },
  // Discarding submits each chosen Draft as `draft`.
  discard: {
    failed: "discard Drafts of",
    done: (name, submitted) => {
      const count = submitted.getAll("draft").length;
      return `Discarded ${count} ${count === 1 ? "Draft" : "Drafts"} of ${name}`;
    },
  },
  generate: {
    failed: "generate Schedules for",
    done: (name) => `Generated Schedules for ${name}`,
  },
  // Starts a Bulk generation, which makes them in the background.
  "generate-all": {
    failed: "start generating Schedules for",
    done: (name) => `Started generating Schedules for ${name}`,
  },
  // Launches a stopped Bulk generation again.
  "generate-rest": {
    failed: "start generating",
    done: (name) => `Started generating ${name}`,
  },
} satisfies Record<string, Verbs>;

function verbsFor(submitted: FormData): Verbs {
  const intent = submitted.get("intent");
  return typeof intent === "string" && Object.hasOwn(verbs, intent)
    ? verbs[intent as keyof typeof verbs]
    : verbs.save;
}

/**
 * `toastSubmission` from `@poc/ui`, naming what the form did and the record it names
 * in `nameField`, or, for a form that submits only a code, the name `nameField` gives
 * from the form.
 */
export function toastSubmission<T>(
  serverAction: () => Promise<T>,
  request: Request,
  nameField: string | ((submitted: FormData) => string),
) {
  return toastSaying(serverAction, request, (form) => {
    const { done, failed } = verbsFor(form);
    const name =
      typeof nameField === "string"
        ? String(form.get(nameField))
        : nameField(form);
    return {
      saved: done(name, form),
      failed: `Couldn’t ${failed} ${name}: something went wrong. Try again.`,
    };
  });
}

/**
 * `toastSubmission` for a form that edits a Legal Entity's Pay group, which its Legal
 * Entity's Archive can overtake, or that generates a Pay group's Schedules: if the
 * server action says it was Archived since the form opened (`ArchivedMeanwhile`),
 * shows its page, with an error toast naming what the form did ("Couldn’t save …",
 * "Couldn’t generate Schedules for …"); what was typed is lost.
 */
export async function toastSaveUnlessArchived<T>(
  serverAction: () => Promise<T>,
  request: Request,
  nameField: string,
) {
  const { failed } = verbsFor(await request.clone().formData());
  const saved = await toastSubmission(serverAction, request, nameField);
  if (isArchivedMeanwhile(saved)) {
    return leaveUnsaved(
      `Couldn’t ${failed} ${saved.archivedName}: it was Archived by someone else`,
      saved.page,
    );
  }
  return saved;
}
