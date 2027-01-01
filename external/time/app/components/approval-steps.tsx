import { approversText } from "@poc/fga/approvers";
import { CheckIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { cn } from "@poc/ui/lib/utils";

import { type StepShown } from "../lib/approval-steps";
import { sentenceCase } from "../lib/policies";
import { onDay, type Said as Words, said } from "../lib/said";
import { Said } from "./said";

/** What became of a step, or is to. */
function standingText(step: StepShown): Words {
  switch (step.standing) {
    case "passed": {
      const { overrode, by, at } = step.passed;
      return said`${overrode ? "Overridden" : "Approved"} by ${by}, ${onDay(at)}`;
    }
    case "recording":
      return `You ${step.does} it by recording it`;
    case "waiting":
      return "Waiting";
    case "next":
      return "Next";
    case "declined":
      return "Declined";
    case "toCome":
      return "";
  }
}

/**
 * The Approval steps of a request, one under another: who each names, by
 * role, and who passed it, by name, with an override's reason, or whether
 * it's the one the request waits at.
 */
export function ApprovalSteps({
  steps,
  label = "Who approves it",
}: {
  steps: readonly StepShown[];
  label?: string;
}) {
  return (
    <ol aria-label={label} className="flex flex-col text-sm">
      {steps.map((step, index) => (
        <li key={index} className="flex gap-3">
          <span aria-hidden className="flex flex-col items-center">
            <span
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full border text-xs",
                step.standing === "passed" &&
                  "border-transparent bg-success-fill text-success-text",
                step.standing === "waiting" &&
                  "border-2 border-progress-mark font-medium",
                step.standing === "declined" &&
                  "border-transparent bg-critical-fill text-critical-text",
              )}
            >
              {step.standing === "passed" ? (
                <CheckIcon className="size-4" />
              ) : step.standing === "declined" ? (
                <XMarkIcon className="size-4" />
              ) : (
                index + 1
              )}
            </span>
            {index < steps.length - 1 && (
              <span className="min-h-3 w-px flex-1 bg-border" />
            )}
          </span>
          <span
            aria-current={step.standing === "waiting" ? "step" : undefined}
            className="flex flex-col pb-3"
          >
            <span className={cn(step.standing === "waiting" && "font-medium")}>
              {sentenceCase(approversText(step.approvers))}
            </span>
            {step.standing !== "toCome" && (
              <span className="text-xs text-muted-foreground">
                <Said words={standingText(step)} />
              </span>
            )}
            {step.passed?.overrode && (
              <span className="text-xs">“{step.passed.overrode.reason}”</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
