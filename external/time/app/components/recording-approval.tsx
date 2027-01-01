import {
  type ApprovalStep,
  type ApproverRoles,
  recordingOf,
  recordingStepsOf,
  recordingText,
} from "../lib/approval-steps";
import { ApprovalSteps } from "./approval-steps";
import { overrideReasonHint } from "../lib/time-off-forms";
import { ReasonField } from "./field";

/** What an Approver recording Time off does to the steps it's to pass. */
export interface RecordingSteps {
  /** The steps the Worker's requests follow now. */
  steps: readonly ApprovalStep[];
  /** What the User is to the Worker. */
  roles: ApproverRoles;
}

/**
 * The Approval steps Time off counting `days` would need, and what recording
 * it does to them, before it's saved, with an Administrator's reason where
 * the first doesn't name them.
 */
export function RecordingApproval({
  steps: { steps, roles },
  typeId,
  days,
  workerName,
  error,
}: {
  steps: RecordingSteps;
  typeId: string;
  days: number;
  workerName: string;
  error: string | undefined;
}) {
  const request = { steps, typeId, days };
  const recording = recordingOf(request, roles);
  return (
    <section aria-label="Its approval" className="flex flex-col gap-2 text-sm">
      <h3 className="font-medium">Who approves it</h3>
      <ApprovalSteps steps={recordingStepsOf(request, roles)} />
      <p aria-live="polite">{recordingText(recording)}</p>
      {recording.passing.may === "override" && (
        <ReasonField
          label="Why you’re overriding Approval step 1"
          hint={overrideReasonHint(workerName)}
          required
          error={error}
        />
      )}
    </section>
  );
}
