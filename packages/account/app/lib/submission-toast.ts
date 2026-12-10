import { ownerChangeToast } from "@poc/ui/components/owner-change-dialog";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useEffect } from "react";
import {
  data,
  isRouteErrorResponse,
  useActionData,
  useNavigate,
} from "react-router";

/**
 * What a `clientAction` gives the page when its submission wasn't saved and
 * an error toast has said why: `leave`, if given, is where to go instead,
 * as the page can't be used to try again.
 */
export type Unsaved = { unsaved: true; leave?: string };

/**
 * What each form's `intent` does, to name it in a toast. The add and edit
 * forms submit none: they save.
 */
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
 * Runs a route's server action, for its `clientAction`. If it fails
 * unexpectedly (a network failure or a 5xx), shows an error toast,
 * "`failurePrefix`: something went wrong. Try again.", and leaves the page
 * and what the User typed as they were, to try again, rather than leaving
 * for the error page. Redirects and other error responses, such as a 404,
 * go on as they would.
 *
 * The page gets `Unsaved` as its action data, with a 500, so nothing is
 * reloaded from a server that may be down.
 */
export async function toastUnexpectedFailure<T>(
  serverAction: () => Promise<T>,
  failurePrefix: string,
) {
  try {
    return await serverAction();
  } catch (error) {
    if (error instanceof Response) throw error;
    if (isRouteErrorResponse(error) && error.status < 500) throw error;
    toastError(`${failurePrefix}: something went wrong. Try again.`);
    return data<Unsaved>({ unsaved: true }, { status: 500 });
  }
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
 * submission went, naming what it did and the record its form's `name`
 * names.
 *
 * - **Saved**: every save redirects, so a redirect, returned or thrown (as
 *   React Router throws a server action's), shows a success toast, "Saved
 *   Acme Construction", "Archived Acme Construction", with what an owner's
 *   email change sent, and goes on. It's said here, where the outcome is
 *   known, rather than by the page watching itself load, which a fast load
 *   or a slow device can skip.
 * - **Failed unexpectedly**: as `toastUnexpectedFailure`, "Couldn't save
 *   Acme Construction: something went wrong. Try again."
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
  const name = form.get("name");
  const saved = () =>
    toastSuccess(
      `${verbs.done} ${name}${ownerChangeToast(form, "ownerEmail")}`,
    );
  return toastUnexpectedFailure(async () => {
    try {
      const result = await serverAction();
      if (isRedirect(result)) saved();
      return result;
    } catch (error) {
      if (isRedirect(error)) saved();
      throw error;
    }
  }, `Couldn't ${verbs.failed} ${name}`);
}

/**
 * Shows an error toast, `message`, and has the page leave for `to`, for a
 * save that can't be tried again, such as an edit to an Account Archived
 * since the form opened. The page gets `Unsaved` as its action data, so
 * `useLeaveUnsaved` has it leave; its 409 stops the page reloading first.
 */
export function leaveUnsaved(message: string, to: string) {
  toastError(message);
  return data<Unsaved>({ unsaved: true, leave: to }, { status: 409 });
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

function isUnsaved(actionData: unknown): actionData is Unsaved {
  return (
    actionData != null &&
    typeof actionData === "object" &&
    "unsaved" in actionData
  );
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
