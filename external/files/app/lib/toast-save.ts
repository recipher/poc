import { type SubmissionMessages, toastOutcome } from "@poc/ui/react-router";

/** What a save posted, as JSON: a clone, as its server action still reads it. */
export const postedIn = async <Posted>(request: Request) =>
  (await request.clone().json()) as Posted;

const isRefused = (answer: unknown) =>
  typeof answer === "object" &&
  answer !== null &&
  "failure" in answer &&
  answer.failure !== undefined;

/**
 * `toastOutcome` for a route of Files', whose saves answer with a redirect, or with
 * no `failure`. One with a `failure` is left to the page to show.
 */
export const toastSave = <Answer>(
  serverAction: () => Promise<Answer>,
  messages: SubmissionMessages,
) => toastOutcome(serverAction, messages, (answer) => !isRefused(answer));
