import {
  leaveUnsaved,
  toastSubmission,
  type SubmissionMessages,
} from "@poc/ui/react-router";

interface Verbs {
  failed: string;
  done: (name: string, submitted: FormData) => string;
  /** It asks first, in a dialog that stays open to say it failed. */
  asks?: true;
}

function draftsIn(submitted: FormData, noun: string) {
  const count = submitted.getAll("draft").length;
  return `${count} ${count === 1 ? noun : `${noun}s`}`;
}

const verbs = {
  save: { failed: "save", done: (name) => `Saved ${name}` },
  add: { failed: "save", done: (name) => `Added ${name}` },
  remove: { failed: "remove", done: (name) => `Removed ${name}`, asks: true },
  // A Payroll provider's email domain, listed or taken off its list.
  "add-domain": { failed: "save", done: (name) => `Added ${name}` },
  "remove-domain": {
    failed: "remove",
    done: (name) => `Removed ${name}`,
    asks: true,
  },
  // One membership of a Payroll provider's, by email, or all of them.
  renew: { failed: "renew", done: (name) => `Renewed ${name}` },
  "renew-all": {
    failed: "renew the members of",
    done: (name) => `Renewed every member of ${name}`,
  },
  // Its Overseas basis, named by the Payroll provider.
  "record-basis": {
    failed: "save the Overseas basis of",
    done: (name) => `Saved the Overseas basis of ${name}`,
  },
  "remove-basis": {
    failed: "remove the Overseas basis of",
    done: (name) => `Removed the Overseas basis of ${name}`,
    asks: true,
  },
  archive: {
    failed: "archive",
    done: (name) => `Archived ${name}`,
    asks: true,
  },
  restore: { failed: "restore", done: (name) => `Restored ${name}` },
  "make-default": {
    failed: "make default",
    done: (name) => `${name} is now the default`,
  },
  // Revert submits the `version` it reverts to.
  revert: {
    failed: "revert",
    done: (name, submitted) =>
      `Reverted ${name} to version ${String(submitted.get("version"))}`,
    asks: true,
  },
  // Approving and discarding submit each chosen Draft as `draft`.
  approve: {
    failed: "approve Schedules for",
    done: (name, submitted) =>
      `Approved ${draftsIn(submitted, "Schedule")} for ${name}`,
    asks: true,
  },
  discard: {
    failed: "discard Drafts of",
    done: (name, submitted) =>
      `Discarded ${draftsIn(submitted, "Draft")} of ${name}`,
    asks: true,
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
 * The hidden or typed fields a form names its record by. Each record's is its own,
 * as adding a Legal Entity names its first Pay group too. The first a form has is
 * the one it's about.
 */
const nameFields = [
  "email",
  "domain",
  "legalName",
  "payrollProviderName",
  "operationsTeamName",
  "milestoneSetName",
  "payGroupName",
  "cycleName",
  // Whatever Schedules are generated for, and an Off-cycle.
  "generatingFor",
  "name",
] as const;
export type NameField = (typeof nameFields)[number];

/** The record a form is about, by the name it submits. */
export const nameIn = (submitted: FormData) =>
  String(
    nameFields
      .map((field) => submitted.get(field))
      .find((name) => name !== null) ?? "it",
  );

/** What a form couldn't do, for the start of an error toast: "Couldn’t save Recipher Ltd". */
export const recordFailure = (submitted: FormData) =>
  `Couldn’t ${verbsFor(submitted).failed} ${nameIn(submitted)}`;

/**
 * What Entities' toasts say about a form: what its `intent` did, and the record it
 * names. What asks first says its own failure, in its dialog.
 */
export function recordToasts(submitted: FormData): SubmissionMessages {
  const { done, failed, asks } = verbsFor(submitted);
  const name = nameIn(submitted);
  return {
    saved: done(name, submitted),
    failed: `${recordFailure(submitted)}: something went wrong. Try again.`,
    refused: `You no longer have permission to ${failed} ${name}.`,
    failedIn: asks ? "dialog" : "toast",
  };
}

/**
 * What a server action returns for a save, or generating, refused because its record was Archived
 * since the form opened: the record's name, and its page, to leave for, as it's
 * read-only now.
 */
export interface ArchivedMeanwhile {
  archivedName: string;
  page: string;
}

function isArchivedMeanwhile(value: unknown): value is ArchivedMeanwhile {
  return value != null && typeof value === "object" && "archivedName" in value;
}

/**
 * `toastSubmission` for a form that edits a record, or generates its Schedules, which someone else's Archive can
 * overtake: if the server action says so (`ArchivedMeanwhile`), it shows the record's
 * page, with an error toast naming what the form did. What was typed is lost.
 */
export async function toastSaveUnlessArchived<T>(
  serverAction: () => Promise<T>,
  request: Request,
) {
  const { failed } = verbsFor(await request.clone().formData());
  const saved = await toastSubmission(serverAction, request, recordToasts);
  if (isArchivedMeanwhile(saved)) {
    return leaveUnsaved(
      `Couldn’t ${failed} ${saved.archivedName}: it was Archived by someone else`,
      saved.page,
    );
  }
  return saved;
}

/**
 * What a server action returns for a change refused for how the record is now: why,
 * which ends its toast, and the page to leave for, which shows it as it is.
 */
interface RefusedMeanwhile {
  refused: string;
  page: string;
}

const isRefusedMeanwhile = (value: unknown): value is RefusedMeanwhile =>
  value != null && typeof value === "object" && "refused" in value;

/**
 * `toastSubmission` for a change that how the record is now may refuse
 * (`RefusedMeanwhile`): it then shows the record's page, with an error toast that
 * starts as `failure` says. What was typed is lost.
 */
export async function toastUnlessRefused<T>(
  serverAction: () => Promise<T>,
  request: Request,
  failure: (submitted: FormData) => string = recordFailure,
) {
  const submitted = await request.clone().formData();
  const written = await toastSubmission(serverAction, request, recordToasts);
  return isRefusedMeanwhile(written)
    ? leaveUnsaved(`${failure(submitted)}: ${written.refused}`, written.page)
    : (written as Exclude<typeof written, RefusedMeanwhile>);
}
