import { type Fetcher, useActionData, useNavigation } from "react-router";

import { isUnsaved } from "./submission-toast";

/**
 * How one of the page's forms is getting on, for a `ConfirmDialog`, a
 * `RestoreButton` or a button that saves: the one submitted with these `fields`, such
 * as an `intent` and the id of a row, or none for the page's only form. `running` is from when it's sent until the page shows it, or why
 * not. `error` is the last failure that `SubmissionMessages` left to a dialog,
 * whichever form's it was, so show it only in the dialog that was sent, as
 * `ConfirmDialog` does.
 */
export function useSubmission(fields: Record<string, string>) {
  const { formData } = useNavigation();
  const actionData = useActionData();
  return {
    running:
      formData !== undefined &&
      Object.entries(fields).every(
        ([name, value]) => formData.get(name) === value,
      ),
    error: isUnsaved(actionData) ? actionData.failed : undefined,
  };
}

/**
 * The same for what a fetcher submits, for a dialog or button with a fetcher of its
 * own. `error` is its last failure, and stays until it has answered again.
 */
export function submissionOf({ state, data }: Pick<Fetcher, "state" | "data">) {
  return {
    running: state !== "idle",
    error: isUnsaved(data) ? data.failed : undefined,
  };
}
