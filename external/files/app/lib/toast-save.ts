import {
  type SubmissionMessages,
  toastUnexpectedFailure,
} from "@poc/ui/react-router";
import { toastSuccess } from "@poc/ui/components/sonner";

/** What a save posted, as JSON: a clone, as its server action still reads it. */
export const postedIn = async <Posted>(request: Request) =>
  (await request.clone().json()) as Posted;

const isRedirect = (value: unknown) =>
  value instanceof Response && value.headers.has("Location");

const isRefused = (answer: unknown) =>
  typeof answer === "object" &&
  answer !== null &&
  "failure" in answer &&
  answer.failure !== undefined;

/**
 * Runs a route's server action for its `clientAction`, with a toast for how the
 * save went. `toastSubmission` does this for an App whose forms post as forms:
 * Files' post JSON, which it would fail to read. So here a save is a redirect, or
 * an answer with no `failure`, which is left to the page to show.
 */
export function toastSave<Answer>(
  serverAction: () => Promise<Answer>,
  { saved, ...unsaved }: SubmissionMessages,
) {
  return toastUnexpectedFailure(async () => {
    try {
      const answer = await serverAction();
      if (!isRefused(answer)) toastSuccess(saved);
      return answer;
    } catch (error) {
      if (isRedirect(error)) toastSuccess(saved);
      throw error;
    }
  }, unsaved);
}
