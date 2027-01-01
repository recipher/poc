import { useEffect } from "react";
import {
  data,
  isRouteErrorResponse,
  useActionData,
  useNavigate,
} from "react-router";

import { toastError, toastSuccess } from "../components/sonner";

type Unsaved = { unsaved: true; leave?: string; failed?: string };

/** What an App says about one submission: each is the whole toast. */
export interface SubmissionMessages {
  saved: string;
  failed: string;
  /**
   * What an open dialog says when the User may no longer do it (403), or
   * `failed` without one.
   */
  refused?: string;
  /**
   * `dialog` leaves `failed` to the open dialog that asked, which would hide a
   * toast: `useSubmission`, or `submissionOf` a fetcher, gives it as `error`.
   */
  failedIn?: "toast" | "dialog";
}

/**
 * Runs a route's server action for its `clientAction`, turning unexpected
 * failures (network or 5xx) into an error toast, `failed`, and `Unsaved` with
 * a 500 so nothing is reloaded from a server that may be down. With `failedIn` a
 * dialog there's no toast, and the page gets `failed` to show there. So it does for
 * a refusal (4xx), which would replace the page and the dialog with it, but not for a
 * 404, as the record has gone.
 */
export async function toastUnexpectedFailure<T>(
  serverAction: () => Promise<T>,
  {
    failed,
    refused = failed,
    failedIn = "toast",
  }: Pick<SubmissionMessages, "failed" | "refused" | "failedIn">,
) {
  try {
    return await serverAction();
  } catch (error) {
    if (error instanceof Response) throw error;
    const status = isRouteErrorResponse(error) ? error.status : 500;
    if (failedIn === "dialog" && status !== 404) {
      const said = status === 403 ? refused : failed;
      return data<Unsaved>({ unsaved: true, failed: said }, { status: 500 });
    }
    if (status < 500) throw error;
    toastError(failed);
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
 * `toastSubmission` for a route whose page posts something other than a form, such
 * as JSON: read the body from a clone of the request to choose the messages.
 * `isSaved` says whether an answer that isn't a redirect is a save.
 */
export function toastOutcome<T>(
  serverAction: () => Promise<T>,
  { saved, ...unsaved }: SubmissionMessages,
  isSaved: (answer: T) => boolean = () => false,
) {
  return toastUnexpectedFailure(async () => {
    try {
      const result = await serverAction();
      if (isRedirect(result) || isSaved(result)) toastSuccess(saved);
      return result;
    } catch (error) {
      if (isRedirect(error)) toastSuccess(saved);
      throw error;
    }
  }, unsaved);
}

/**
 * Runs a route's server action for its `clientAction`, and says how the
 * submission went, in the App's `messages` for the form submitted.
 *
 * - **Saved**: a redirect, returned or thrown (as React Router throws a server
 *   action's), shows `saved` and goes on. So does an answer that `isSaved` says is
 *   one, which a save sent by a fetcher needs: it answers with data, as its redirect
 *   would take the whole page elsewhere. It's said here, where the outcome is known,
 *   rather than by the page watching itself load, which a fast load or a slow device
 *   can skip.
 * - **Failed unexpectedly**: as `toastUnexpectedFailure`, with `failed`. A
 *   fetcher's page reads it with `submissionOf`.
 * - **Anything else** goes on as it would, saying nothing: a refusal the
 *   page shows inline, or an error response, such as a 404, for its error
 *   boundary.
 *
 * For a submission that saves nothing, such as a preview, `messages` gives
 * `undefined`, and the server action runs as if this weren't here.
 */
export async function toastSubmission<T>(
  serverAction: () => Promise<T>,
  request: Request,
  messages: (submitted: FormData) => SubmissionMessages | undefined,
  isSaved?: (answer: T) => boolean,
) {
  // A clone, as the server action still has to read the body.
  const said = messages(await request.clone().formData());
  return said ? toastOutcome(serverAction, said, isSaved) : serverAction();
}

/** Returns 409 so React Router skips revalidating before `useLeaveUnsaved` navigates away. */
export function leaveUnsaved(message: string, to: string) {
  toastError(message);
  return data<Unsaved>({ unsaved: true, leave: to }, { status: 409 });
}

export function invalidIn<T>(actionData: T) {
  return actionData && typeof actionData === "object" && "errors" in actionData
    ? (actionData as Extract<T, { errors: unknown }>)
    : undefined;
}

export function isUnsaved(actionData: unknown): actionData is Unsaved {
  return (
    actionData != null &&
    typeof actionData === "object" &&
    "unsaved" in actionData
  );
}

export function useLeaveUnsaved() {
  const navigate = useNavigate();
  const actionData = useActionData();
  const leave = isUnsaved(actionData) ? actionData.leave : undefined;
  useEffect(() => {
    if (leave) void navigate(leave);
  }, [leave, navigate]);
}
