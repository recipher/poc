import type { SubmissionMessages } from "@poc/ui/react-router";

import { milestoneStateLabels, milestoneStates } from "./pay-runs";

/** What the toast says about a Note, whose form's `name` names the Pay run. */
export function noteToasts(submitted: FormData): SubmissionMessages {
  const name = submitted.get("name");
  return {
    saved: `Added the Note to ${name}`,
    failed: `Couldn’t add the Note to ${name}: something went wrong. Try again.`,
  };
}

/** What moving a Milestone is called: "mark Inputs due Blocked". */
function moveOf(submitted: FormData) {
  const name = submitted.get("name");
  const state = milestoneStates.find((each) => each === submitted.get("state"));
  const label = state ? milestoneStateLabels[state] : "";
  return submitted.has("editing")
    ? {
        did: `Saved the reason for ${name}`,
        todo: `save the reason for ${name}`,
      }
    : { did: `Marked ${name} ${label}`, todo: `mark ${name} ${label}` };
}

/**
 * What's said about a Milestone's move, or its reason's edit. One with a reason
 * comes from a dialog, which shows its own failure.
 */
export function milestoneToasts(submitted: FormData): SubmissionMessages {
  const { did, todo } = moveOf(submitted);
  return {
    saved: did,
    failed: `Couldn’t ${todo}: something went wrong. Try again.`,
    refused: `You no longer have permission to ${todo}.`,
    failedIn: submitted.has("reason") ? "dialog" : "toast",
  };
}

/** What's said of a move refused because the Pay run's Off-cycle is Archived. */
export const offCycleArchivedToast = (submitted: FormData) =>
  `Couldn’t ${moveOf(submitted).todo}: its Off-cycle is Archived. Restore it in Entities first.`;
