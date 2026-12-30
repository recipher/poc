import { approversText } from "@poc/fga/approvers";
import type { StepWarning } from "../lib/approval-warnings";
import { type ApprovalStep, approverKindsOf } from "../lib/approval-steps";
import { conditionsText } from "../lib/approval-workflow";
import { sentenceCase } from "../lib/policies";

/** Needs putting right: amber, as Time's other warnings are. */
export function ApprovalWarning({ children }: { children: string }) {
  return (
    <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
      {children}
    </p>
  );
}

/** Of an Account whose steps need more people than hold their roles. */
export const TooFewPeople = () => (
  <ApprovalWarning>
    Nobody may approve two steps of one request, and there are too few people
    here for these. Some requests will wait for an Administrator.
  </ApprovalWarning>
);

export const StepWarningText = ({ warning }: { warning: StepWarning }) =>
  warning.needed ? (
    <ApprovalWarning>{warning.text}</ApprovalWarning>
  ) : (
    <p className="text-muted-foreground">{warning.text}</p>
  );

export function ApprovalStepCard({
  step,
  number,
  typeNames,
  warning,
}: {
  step: ApprovalStep;
  /** Its place, from 1. */
  number: number;
  typeNames: Readonly<Record<string, string>>;
  warning?: StepWarning | undefined;
}) {
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <h3 className="font-medium">Step {number}</h3>
      <div>
        <p>{sentenceCase(approversText(approverKindsOf(step)))}</p>
        <p className="text-muted-foreground">
          {conditionsText(step, typeNames)}
        </p>
      </div>
      {warning && <StepWarningText warning={warning} />}
    </li>
  );
}
