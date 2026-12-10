import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useEffect } from "react";
import {
  data,
  isRouteErrorResponse,
  useActionData,
  useNavigate,
} from "react-router";

/**
 * Ported from Account's submission toasts: what a `clientAction` gives the
 * page when its submission wasn't saved and an error toast has said why:
 * `leave`, if given, is where to go instead, as the page can't be used to
 * try again.
 */
export type Unsaved = { unsaved: true; leave?: string };

/**
 * What each form's `intent` does, to name it in a toast: what a failure
 * couldn't do, and what's said of `name` once it's done. Add's form submits
 * `add`, and a Legal Entity's page, its Pay groups tab and a Payroll
 * provider's or Milestone set's page `archive` or `restore`, and a
 * Milestone set's page `make-default`, and a Milestone set version's page
 * `revert` (`verbsFor`); a form with no `intent`, Edit's, saves. A failed
 * add says "save", as Account's does.
 */
const verbs = {
  save: { failed: "save", done: (name: string) => `Saved ${name}` },
  add: { failed: "save", done: (name: string) => `Added ${name}` },
  archive: { failed: "archive", done: (name: string) => `Archived ${name}` },
  restore: { failed: "restore", done: (name: string) => `Restored ${name}` },
  "make-default": {
    failed: "make default",
    done: (name: string) => `${name} is now the default`,
  },
};

function verbsFor(submitted: FormData) {
  const intent = submitted.get("intent");
  // A Milestone set version's Revert submits the `version` it reverts to.
  if (intent === "revert") {
    const version = String(submitted.get("version"));
    return {
      failed: "revert",
      done: (name: string) => `Reverted ${name} to version ${version}`,
    };
  }
  return intent === "add" ||
    intent === "archive" ||
    intent === "restore" ||
    intent === "make-default"
    ? verbs[intent]
    : verbs.save;
}

/**
 * The record a form's toasts name, as submitted: the Legal Entity's legal
 * name, or, from a form with none, a Pay group's `payGroupName`, the field
 * the Pay group form and the Pay groups tab's Archive and Restore submit,
 * a Payroll provider's `payrollProviderName`, the field the Payroll
 * provider form and its page's Archive and Restore submit, or a Milestone
 * set's `milestoneSetName`, the field the Milestone set form and its
 * page's Make default, Archive and Restore submit. Add a legal entity submits both of the first two, and
 * names the Legal Entity.
 */
const nameIn = (submitted: FormData) =>
  submitted.get("legalName") ??
  submitted.get("payGroupName") ??
  submitted.get("payrollProviderName") ??
  submitted.get("milestoneSetName");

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
 * submission went, naming what it did and the Legal Entity its form names.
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
) {
  // A clone, as the server action still has to read the body.
  const form = await request.clone().formData();
  const verbs = verbsFor(form);
  const name = String(nameIn(form));
  try {
    const result = await serverAction();
    if (isRedirect(result)) toastSuccess(verbs.done(name));
    return result;
  } catch (error) {
    if (isRedirect(error)) toastSuccess(verbs.done(name));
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
 * What a server action returns for a save refused because its Legal Entity
 * or Payroll provider was Archived since the form opened: the Legal
 * Entity's legal name or the Payroll provider's name, and its page, to
 * leave for, as it's read-only now.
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
 * which its Legal Entity's Archive can overtake, or a Payroll provider,
 * which its own Archive can: if the server action says
 * it was Archived since the form opened (`ArchivedMeanwhile`), shows its
 * page, with an error toast (`leaveUnsaved`); what was typed is lost.
 */
export async function toastSaveUnlessArchived<T>(
  serverAction: () => Promise<T>,
  request: Request,
) {
  const saved = await toastSubmission(serverAction, request);
  if (isArchivedMeanwhile(saved)) {
    return leaveUnsaved(
      `Couldn’t save ${saved.archivedName}: it was archived by someone else`,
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
