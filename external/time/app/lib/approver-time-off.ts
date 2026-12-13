/**
 * What an Approver may do to a Worker's Time off on their page in Team:
 * correct the dates of any Standing Time off, days gone included, Open
 * Absence's first day among them; cancel anything Approved or Recorded, at
 * any time; and end Open Absence. A Requested request is declined, not
 * cancelled (`Decide`). Correcting and cancelling are deciding
 * (`can_decide_time`), so never on one's own; ending is recording Absence
 * (`can_manage_time`). An Archived Worker's Time off may be corrected only
 * to cut it, which the data says when it refuses. Pure and client-safe.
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
 * `can_decide_time` on its Worker.
 */
export function approverMay(
  timeOff: { state: TimeOffState; lastDay: string | null },
  { decides }: { decides: boolean },
): ApproverMay {
  const open = timeOff.state === "recorded" && timeOff.lastDay === null;
  const standing = ["requested", "approved", "recorded"].includes(
    timeOff.state,
  );
  return {
    ...(decides && standing ? { correct: true as const } : {}),
    ...(decides &&
    (timeOff.state === "approved" || timeOff.state === "recorded")
      ? { cancel: true as const }
      : {}),
    ...(open ? { end: true as const } : {}),
  };
}
