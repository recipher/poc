import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useEffect, useRef } from "react";
import {
  data,
  isRouteErrorResponse,
  redirect,
  useActionData,
  useFormAction,
  useLocation,
  useNavigation,
} from "react-router";

/**
 * Whether the submission in hand has already shown an error toast, so the
 * page mustn't confirm it. Set by the `clientAction` helpers below, read by
 * `useSubmissionToast` once the submission ends. One submission runs at a
 * time, as these pages submit by navigating.
 */
let failed = false;

/** What a `clientAction` gives the page when its save failed unexpectedly. */
export type Unsaved = { unsaved: true };

/**
 * Runs a route's server action, for its `clientAction`. If it fails
 * unexpectedly (a network failure or a 5xx), shows an error toast,
 * "`couldnt`: something went wrong. Try again.", and leaves the page and
 * what the User typed as they were, to try again, rather than leaving for
 * the error page. Redirects and other error responses, such as a 404, go on
 * as they would.
 *
 * The page gets `Unsaved` as its action data, with a 500, so nothing is
 * reloaded from a server that may be down.
 */
export async function toastUnexpectedFailure<T>(
  serverAction: () => Promise<T>,
  couldnt: string,
) {
  failed = false;
  try {
    return await serverAction();
  } catch (error) {
    if (error instanceof Response) throw error;
    if (isRouteErrorResponse(error) && error.status < 500) throw error;
    failed = true;
    toastError(`${couldnt}: something went wrong. Try again.`);
    return data<Unsaved>({ unsaved: true }, { status: 500 });
  }
}

/**
 * Leaves for `to` with an error toast, `message`, for a save that can't be
 * tried again, such as an edit to an Account Archived since the form opened.
 */
export function leaveUnsaved(message: string, to: string) {
  failed = true;
  toastError(message);
  return redirect(to);
}

/**
 * Shows a success toast once this route's own submission saves: `saved`
 * gets what was submitted and gives the message, naming the record ("Saved
 * Acme Construction").
 *
 * The page that submitted shows it, so nothing carries it across the
 * redirect. A save redirects, either to another page (add and edit, to the
 * detail page; Archive and restore from the Workers tab, to the Details
 * tab), seen while this page is still here loading it, or back to this page
 * (Archive and restore from the Details tab), seen once it's done with no
 * action data. Action data means the save was refused and the page shows
 * why, inline or, for an unexpected failure, in the error toast
 * `toastUnexpectedFailure` showed. A redirect after `leaveUnsaved` isn't a
 * save either. A thrown error leaves for the error page, and a Nudge's
 * revalidation or a reload submits nothing, so none of those shows a toast.
 */
export function useSubmissionToast(saved: (submitted: FormData) => string) {
  const navigation = useNavigation();
  // Where this route's forms post. The Account's page posts here from either
  // of its tabs, so it isn't always the page's own address.
  const action = new URL(useFormAction(), "http://here").pathname;
  const { pathname } = useLocation();
  const actionData = useActionData();
  // What this route submitted, until its submission ends.
  const submitted = useRef<FormData | undefined>(undefined);
  const message = useRef(saved);

  useEffect(() => {
    message.current = saved;
  });

  useEffect(() => {
    if (navigation.state === "submitting") {
      const posted =
        navigation.formMethod !== "GET" &&
        new URL(navigation.formAction, "http://here").pathname === action;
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
    // Its `clientAction` has already shown why it wasn't saved.
    const unsaved = failed;
    failed = false;
    if (!unsaved) toastSuccess(message.current(form));
  }, [navigation, action, pathname, actionData]);
}
