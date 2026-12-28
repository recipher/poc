import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useEffect } from "react";
import {
  data,
  isRouteErrorResponse,
  useActionData,
  useNavigate,
} from "react-router";

import { isoWeekdayIn, isoWeekdayNames } from "./working-weeks";

/**
 * Ported from Account's submission toasts: what a `clientAction` gives the
 * page when its submission wasn't saved and an error toast has said why:
 * `leave`, if given, is where to go instead, as the page can't be used to
 * try again.
 */
export type Unsaved = { unsaved: true; leave?: string };

/** What a form did, to name it in a toast. */
interface Verbs {
  /** What a failure couldn't do: "Couldn’t save …". */
  failed: string;
  /** What's said of `name` once it's done, from what was `submitted`. */
  done: (name: string, submitted: FormData) => string;
}

/**
 * What each form's `intent` does. A form with no `intent`, or one not
 * here, such as Edit's, saves. A failed add says "save", as Account's does.
 */
const verbs = {
  save: { failed: "save", done: (name) => `Saved ${name}` },
  add: { failed: "save", done: (name) => `Added ${name}` },
  remove: { failed: "remove", done: (name) => `Removed ${name}` },
  // A Payroll provider's email domain, listed or taken off its list.
  "add-domain": { failed: "save", done: (name) => `Added ${name}` },
  "remove-domain": { failed: "remove", done: (name) => `Removed ${name}` },
  // One membership of a Payroll provider's, by email, or all of them.
  renew: { failed: "renew", done: (name) => `Renewed ${name}` },
  "renew-all": {
    failed: "renew the members of",
    done: (name) => `Renewed every member of ${name}`,
  },
  // Its Overseas basis, named by the Payroll provider.
  "record-basis": {
    failed: "save the overseas basis of",
    done: (name) => `Saved the overseas basis of ${name}`,
  },
  "remove-basis": {
    failed: "remove the overseas basis of",
    done: (name) => `Removed the overseas basis of ${name}`,
  },
  archive: { failed: "archive", done: (name) => `Archived ${name}` },
  restore: { failed: "restore", done: (name) => `Restored ${name}` },
  "make-default": {
    failed: "make default",
    done: (name) => `${name} is now the default`,
  },
  // A Working week's day toggle submits its `day` and `working`.
  "set-day": {
    failed: "save",
    done: (name, submitted) => {
      const day = isoWeekdayNames[isoWeekdayIn(submitted)!];
      return submitted.get("working") === "true"
        ? `${day} is now a Working day in ${name}`
        : `${day} is no longer a Working day in ${name}`;
    },
  },
  // Approving submits each chosen Draft as `draft`.
  approve: {
    failed: "approve schedules for",
    done: (name, submitted) => {
      const count = submitted.getAll("draft").length;
      return `Approved ${count} ${count === 1 ? "schedule" : "schedules"} for ${name}`;
    },
  },
  // Discarding submits each chosen Draft as `draft`.
  discard: {
    failed: "discard drafts of",
    done: (name, submitted) => {
      const count = submitted.getAll("draft").length;
      return `Discarded ${count} ${count === 1 ? "draft" : "drafts"} of ${name}`;
    },
  },
  generate: {
    failed: "generate schedules for",
    done: (name) => `Generated schedules for ${name}`,
  },
  // Revert submits the `version` it reverts to.
  revert: {
    failed: "revert",
    done: (name, submitted) =>
      `Reverted ${name} to version ${String(submitted.get("version"))}`,
  },
} satisfies Record<string, Verbs>;

function verbsFor(submitted: FormData): Verbs {
  const intent = submitted.get("intent");
  return typeof intent === "string" && Object.hasOwn(verbs, intent)
    ? verbs[intent as keyof typeof verbs]
    : verbs.save;
}

/** Whether `value` is a redirect, as a server action that saved answers. */
function isRedirect(value: unknown): value is Response {
  return (
    value instanceof Response &&
    value.status >= 300 &&
    value.status < 400 &&
    value.headers.has("Location")
  );
}

/**
 * Runs a route's server action for its `clientAction`, and says how the
 * submission went, naming what it did and the record its form names in
 * `nameField`, such as `legalName` or `milestoneSetName`, or, for a form
 * that submits only a code, the name `nameField` gives from the form.
 *
 * - **Saved**: every save redirects, so a redirect, returned or thrown (as
 *   React Router throws a server action's), shows a success toast, "Saved
 *   Recipher Ltd", "Archived Recipher Ltd", and goes on. It's said here,
 *   where the outcome is known, rather than by the page watching itself
 *   load, which a fast load or a slow device can skip.
 * - **Failed unexpectedly** (a network failure or a 5xx): an error toast,
 *   "Couldn’t save Recipher Ltd: something went wrong. Try again.", and the
 *   page and what the User typed stay as they were, to try again, rather
 *   than leaving for the error page. The page gets `Unsaved` as its action
 *   data, with a 500, so nothing is reloaded from a server that may be down.
 * - **Anything else** goes on as it would, saying nothing: a refusal the
 *   page shows inline, or an error response, such as a 404, for its error
 *   boundary.
 */
export async function toastSubmission<T>(
  serverAction: () => Promise<T>,
  request: Request,
  nameField: string | ((submitted: FormData) => string),
) {
  // A clone, as the server action still has to read the body.
  const form = await request.clone().formData();
  const verbs = verbsFor(form);
  const name =
    typeof nameField === "string"
      ? String(form.get(nameField))
      : nameField(form);
  try {
    const result = await serverAction();
    if (isRedirect(result)) toastSuccess(verbs.done(name, form));
    return result;
  } catch (error) {
    if (isRedirect(error)) toastSuccess(verbs.done(name, form));
    if (error instanceof Response) throw error;
    if (isRouteErrorResponse(error) && error.status < 500) throw error;
    toastError(
      `Couldn’t ${verbs.failed} ${name}: something went wrong. Try again.`,
    );
    return data<Unsaved>({ unsaved: true }, { status: 500 });
  }
}

/**
 * Shows an error toast, `message`, and has the page leave for `to`, for a
 * save that can't be tried again, such as an edit to a Legal Entity
 * Archived since the form opened. The page gets `Unsaved` as its action
 * data, so `useLeaveUnsaved` has it leave; its 409
 * stops the page reloading first.
 */
export function leaveUnsaved(message: string, to: string) {
  toastError(message);
  return data<Unsaved>({ unsaved: true, leave: to }, { status: 409 });
}

/**
 * What a server action returns for a save refused because its Legal Entity,
 * Payroll provider or Operations team was Archived since the form opened:
 * the Legal Entity's legal name or the other's name, and its page, to leave
 * for, as it's read-only now.
 */
export interface ArchivedMeanwhile {
  archivedName: string;
  page: string;
}

function isArchivedMeanwhile(value: unknown): value is ArchivedMeanwhile {
  return value != null && typeof value === "object" && "archivedName" in value;
}

/**
 * `toastSubmission` for a form that edits a Legal Entity or its Pay group,
 * which its Legal Entity's Archive can overtake, or a Payroll provider or
 * an Operations team, which its own Archive can, or that generates a Pay group's Schedules: if
 * the server action says it was Archived since the form opened
 * (`ArchivedMeanwhile`), shows its page, with an error toast
 * (`leaveUnsaved`) naming what the form did ("Couldn’t save …",
 * "Couldn’t generate schedules for …"); what was typed is lost.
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
      `Couldn’t ${failed} ${saved.archivedName}: it was archived by someone else`,
      saved.page,
    );
  }
  return saved;
}

function isUnsaved(actionData: unknown): actionData is Unsaved {
  return (
    actionData != null &&
    typeof actionData === "object" &&
    "unsaved" in actionData
  );
}

/**
 * The fields a form's action data says are invalid, if it says so, rather
 * than that the save failed some other way.
 */
export function invalidIn<T>(actionData: T) {
  return actionData && typeof actionData === "object" && "errors" in actionData
    ? (actionData as Extract<T, { errors: unknown }>)
    : undefined;
}

/**
 * Has the page leave, if its save can't be tried again from here, for where
 * its `clientAction` said, once `leaveUnsaved`'s error toast has said why.
 * Saving says so in `toastSubmission`, as it's sure then; refusals show
 * inline.
 */
export function useLeaveUnsaved() {
  const navigate = useNavigate();
  const actionData = useActionData();
  const leave = isUnsaved(actionData) ? actionData.leave : undefined;
  useEffect(() => {
    if (leave) void navigate(leave);
  }, [leave, navigate]);
}
