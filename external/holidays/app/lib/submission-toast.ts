import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useEffect, useRef } from "react";
import {
  data,
  isRouteErrorResponse,
  useActionData,
  useFormAction,
  useLocation,
  useNavigate,
  useNavigation,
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

function verbsFor(submitted: FormData) {
  const intent = submitted.get("intent");
  return intent === "add" || intent === "remove" || intent === "restore"
    ? verbs[intent]
    : verbs.save;
}

/**
 * What an error toast starts with for `request`'s submission, naming what
 * it tried and the record its form's `name` names: "Couldn't add
 * Christmas Day", "Couldn't save Christmas Day", "Couldn't remove
 * Christmas Day".
 */
export async function failurePrefixFor(request: Request) {
  // A clone, as the server action still has to read the body.
  const submitted = await request.clone().formData();
  return `Couldn't ${verbsFor(submitted).failed} ${submitted.get("name")}`;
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
 * `useSubmissionToast` knows it wasn't saved and leaves; its 409 stops the
 * page reloading first.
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

/** `url`'s path, whether or not it has an origin. */
function pathOf(url: string) {
  return new URL(url, "http://pathname.invalid").pathname;
}

function isUnsaved(actionData: unknown): actionData is Unsaved {
  return (
    actionData != null &&
    typeof actionData === "object" &&
    "unsaved" in actionData
  );
}

/**
 * Shows a success toast once this route's own submission saves, naming
 * what it did and the record its form's `name` names ("Added Christmas
 * Day", "Saved Christmas Day").
 *
 * The page that submitted shows it, so nothing carries it across the
 * redirect. A save redirects, either to another page (add and edit, to the
 * Holiday's page), seen while this page is still here loading it, or back
 * to this page (Remove and restore), seen once it's done with no action
 * data.
 * Action data means the save was refused and the page shows why, inline or,
 * when it's `Unsaved`, in the error toast its `clientAction` showed; then,
 * if it says to leave, the page leaves. A thrown error leaves for the error
 * page, and a revalidation or a reload submits nothing, so none of
 * those shows a toast.
 *
 * `restoredNote`, if given, follows a restore's toast after a colon, as
 * the page says once it has loaded again: "Restored Christmas Day:
 * HolidayAPI no longer lists it, so it's Dropped".
 */
export function useSubmissionToast({
  restoredNote,
}: { restoredNote?: string } = {}) {
  const navigation = useNavigation();
  const navigate = useNavigate();
  // Where this route's forms post, as `navigation.formAction` gives it.
  const action = pathOf(useFormAction());
  const { pathname } = useLocation();
  const actionData = useActionData();
  // What this route submitted, until its submission ends.
  const submitted = useRef<FormData | undefined>(undefined);

  useEffect(() => {
    if (navigation.state === "submitting") {
      const posted =
        navigation.formMethod !== "GET" &&
        pathOf(navigation.formAction) === action;
      submitted.current = posted ? navigation.formData : undefined;
      return;
    }
    const form = submitted.current;
    if (!form) return;
    if (navigation.state === "loading") {
      // Redirected to another page: saved. This page is about to go.
      if (navigation.location.pathname === pathname) return;
    } else if (actionData != null) {
      // Back here with the reason it was refused.
      submitted.current = undefined;
      return;
    }
    submitted.current = undefined;
    const done = `${verbsFor(form).done} ${form.get("name")}`;
    const note = form.get("intent") === "restore" ? restoredNote : undefined;
    toastSuccess(note ? `${done}: ${note}` : done);
  }, [navigation, action, pathname, actionData, restoredNote]);

  const leave = isUnsaved(actionData) ? actionData.leave : undefined;
  useEffect(() => {
    if (leave) void navigate(leave);
  }, [leave, navigate]);
}
