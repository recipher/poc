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
