import { ownerChangeToast } from "@poc/ui/components/owner-change-dialog";
import { toastError, toastSuccess } from "@poc/ui/components/sonner";
import { useEffect } from "react";
import {
  data,
  isRouteErrorResponse,
  useActionData,
  useNavigate,
} from "react-router";

export type Unsaved = { unsaved: true; leave?: string };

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

/** Returns `Unsaved` with 500 on network/5xx failures so the page stays put and skips revalidation against a failing server. */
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

function isRedirect(value: unknown): value is Response {
  return (
    value instanceof Response &&
    value.status >= 300 &&
    value.status < 400 &&
    value.headers.has("Location")
  );
}

/** Toasts success on redirect here (rather than watching the next load, which fast loads or slow devices can skip) and error on unexpected failure. */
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

export function useLeaveUnsaved() {
  const navigate = useNavigate();
  const actionData = useActionData();
  const leave = isUnsaved(actionData) ? actionData.leave : undefined;
  useEffect(() => {
    if (leave) void navigate(leave);
  }, [leave, navigate]);
}
