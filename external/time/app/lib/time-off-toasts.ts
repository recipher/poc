import type { SubmissionMessages } from "@poc/ui/react-router";

/** What approving those ticked in Team's requests says. */
export function approvedToasts(submitted: FormData): SubmissionMessages {
  const { length } = JSON.parse(String(submitted.get("requests"))) as unknown[];
  const requests = length === 1 ? "the request" : `${length} requests`;
  return {
    saved: `Approved ${requests}`,
    failed: `Couldn’t approve ${requests}: something went wrong. Try again.`,
  };
}

/** Time off of a Type by name, and whose where it isn't the User's own. */
export const timeOffName = (typeName: string, workerName?: string) =>
  workerName ? `${workerName}’s ${typeName}` : typeName;

/**
 * Whether the action's `answer` is a save, for its toast. What's left undecided by
 * "Approve all" is said on the page instead.
 */
export const isTimeOffSaved = (answer: object) =>
  "ok" in answer &&
  !("undecided" in answer && (answer.undecided as unknown[])?.length);
