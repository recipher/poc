/**
 * What an Approver may do to a Worker's Time off on their page in Team
 * (#690): correct the dates of any Standing Time off with a last day, days
 * gone included; cancel anything Approved or Recorded, at any time; and
 * end Open Absence. A Requested request is declined, not cancelled
 * (`Decide`). Correcting and cancelling are deciding (`can_decide_time`),
 * so never on one's own; ending is recording Absence (`can_manage_time`).
 * An Archived Worker's Time off may only be cancelled or ended. Pure and
 * client-safe.
 */
import type { TimeOffState } from "./time-off.ts";

/** What an Approver may do to opened Time off. */
export interface ApproverMay {
  correct?: true;
  cancel?: true;
  end?: true;
}

/**
 * What an Approver may do to `timeOff`: `decides` when they hold
 * `can_decide_time` on its Worker, who is `archived` or not.
 */
export function approverMay(
  timeOff: { state: TimeOffState; lastDay: string | null },
  { decides, archived }: { decides: boolean; archived: boolean },
): ApproverMay {
  const open = timeOff.state === "recorded" && timeOff.lastDay === null;
  const standing = ["requested", "approved", "recorded"].includes(
    timeOff.state,
  );
  return {
    ...(decides && !archived && standing && !open
      ? { correct: true as const }
      : {}),
    ...(decides &&
    (timeOff.state === "approved" || timeOff.state === "recorded")
      ? { cancel: true as const }
      : {}),
    ...(open ? { end: true as const } : {}),
  };
}
