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
 * Ported from Account's submission toasts: what a `clientAction` gives the
 * page when its submission wasn't saved and an error toast has said why:
 * `leave`, if given, is where to go instead, as the page can't be used to
 * try again.
 */
export type Unsaved = { unsaved: true; leave?: string };

/**
 * What each form's `intent` does, to name it in a toast. Add's form submits
 * `add`, and a Legal Entity's page `archive` or `restore`; a form with no
 * `intent`, Edit's, saves. A failed add says "save", as Account's does.
 */
const verbs = {
  save: { failed: "save", done: "Saved" },
  add: { failed: "save", done: "Added" },
  archive: { failed: "archive", done: "Archived" },
  restore: { failed: "restore", done: "Restored" },
};

function verbsFor(submitted: FormData) {
  const intent = submitted.get("intent");
  return intent === "add" || intent === "archive" || intent === "restore"
    ? verbs[intent]
    : verbs.save;
}

/**
 * The record a form's toasts name: the Legal Entity's legal name, as
 * submitted.
 */
const nameIn = (submitted: FormData) => submitted.get("legalName");

/**
 * What an error toast starts with for `request`'s submission, naming what
 * it tried and the Legal Entity its form names: "Couldn’t save Recipher
 * Ltd", "Couldn’t archive Recipher Ltd".
 */
export async function failurePrefixFor(request: Request) {
  // A clone, as the server action still has to read the body.
  const submitted = await request.clone().formData();
  return `Couldn’t ${verbsFor(submitted).failed} ${nameIn(submitted)}`;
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
 * Shows an error toast, `message`, and has the page leave for `to`, for a
 * save that can't be tried again, such as an edit to a Legal Entity
 * Archived since the form opened. The page gets `Unsaved` as its action
 * data, so `useSubmissionToast` knows it wasn't saved and leaves; its 409
 * stops the page reloading first.
 */
export function leaveUnsaved(message: string, to: string) {
  toastError(message);
  return data<Unsaved>({ unsaved: true, leave: to }, { status: 409 });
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

/** `url`'s path, whether or not it has an origin. */
function pathOf(url: string) {
  return new URL(url, "http://pathname.invalid").pathname;
}

/**
 * Shows a success toast once this route's own submission saves, naming
 * what it did and the Legal Entity its form names ("Added Recipher Ltd",
 * "Archived Recipher Ltd").
 *
 * The page that submitted shows it, so nothing carries it across the
 * redirect. A save redirects, either to another page (Add and Edit, to the
 * Legal Entity's page; Archive and restore with a `changes-page` in the
 * address, to the page without it), seen while this page is still here
 * loading it, or back to this page (Archive and restore without one), seen
 * once it's done with no action data. Its forms are known by the route's form
 * action, not the page's address, as a Legal Entity's page posts to itself
 * whatever page of Changes it shows. Action data means the save was refused and the page shows why,
 * inline or, when it's `Unsaved`, in the error toast its `clientAction`
 * showed; then, if it says to leave, the page leaves. A thrown error
 * leaves for the error page, and a revalidation or a reload submits
 * nothing, so none of those shows a toast.
 */
export function useSubmissionToast() {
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
    toastSuccess(`${verbsFor(form).done} ${nameIn(form)}`);
  }, [navigation, action, pathname, actionData]);

  const leave = isUnsaved(actionData) ? actionData.leave : undefined;
  useEffect(() => {
    if (leave) void navigate(leave);
  }, [leave, navigate]);
}
