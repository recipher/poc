import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useEffect } from "react";
import {
  data,
  isRouteErrorResponse,
  redirect,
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
 * What each form's `intent` does, to name it in a toast. Add's form submits
 * `add`, and a Holiday's page `remove` or `restore`; a form with no
 * `intent`, Edit's, saves.
 */
const verbs = {
  save: { failed: "save", done: "Saved" },
  add: { failed: "add", done: "Added" },
  remove: { failed: "remove", done: "Removed" },
  restore: { failed: "restore", done: "Restored" },
};

/** What a form's toasts say: `failed` before why it failed. */
export interface Said {
  done: string;
  failed: string;
}

/** What a Holiday's form says, naming it by its `name`. */
function holidaySaid(submitted: FormData): Said {
  const intent = submitted.get("intent");
  const { done, failed } =
    intent === "add" || intent === "remove" || intent === "restore"
      ? verbs[intent]
      : verbs.save;
  const name = submitted.get("name");
  return { done: `${done} ${name}`, failed: `Couldn't ${failed} ${name}` };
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

/**
 * What a server action answers, in place of its redirect, when a save worked
 * and its toast says more than the redirect can carry: `note` follows the
 * toast after a colon, and `to` is where to go, as the redirect would have.
 */
export type SavedWithNote = { saved: { to: string; note: string } };

function isSavedWithNote(value: unknown): value is SavedWithNote {
  return value != null && typeof value === "object" && "saved" in value;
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
 * names, or as `saidOf` words it from the form.
 *
 * - **Saved**: every save redirects, so a redirect, returned or thrown (as
 *   React Router throws a server action's), shows a success toast, "Added
 *   Christmas Day", "Removed Christmas Day", and goes on. It's said here,
 *   where the outcome is known, rather than by the page watching itself
 *   load, which a fast load or a slow device can skip. A save whose toast
 *   needs more answers `SavedWithNote` instead, and goes where it says:
 *   "Restored Christmas Day: HolidayAPI no longer lists it, so it's
 *   Dropped".
 * - **Failed unexpectedly**: as `toastUnexpectedFailure`, "Couldn't add
 *   Christmas Day: something went wrong. Try again."
 * - **Anything else** goes on as it would, saying nothing: a refusal the
 *   page shows inline or its `clientAction` says, or an error response,
 *   such as a 404, for its error boundary.
 */
export async function toastSubmission<T>(
  serverAction: () => Promise<T>,
  request: Request,
  saidOf: (submitted: FormData) => Said = holidaySaid,
) {
  // A clone, as the server action still has to read the body.
  const form = await request.clone().formData();
  const { done, failed } = saidOf(form);
  return toastUnexpectedFailure(async () => {
    try {
      const result = await serverAction();
      if (isSavedWithNote(result)) {
        toastSuccess(`${done}: ${result.saved.note}`);
        return redirect(result.saved.to);
      }
      if (isRedirect(result)) toastSuccess(done);
      return result as Exclude<T, SavedWithNote>;
    } catch (error) {
      if (isRedirect(error)) toastSuccess(done);
      throw error;
    }
  }, failed);
}

/**
 * Why a write to a Holiday read-only since the page loaded wasn't made,
 * by what made it so, for after "Couldn't save Plough Monday: ".
 */
export const refusals = {
  removed: "it was removed by someone else",
  dropped: "Sync dropped it",
};

/**
 * Shows an error toast, `message`, and has the page leave for `to`, for a
 * save that can't be tried again, such as an edit to a Holiday Removed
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
