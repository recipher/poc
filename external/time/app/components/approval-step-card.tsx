import type { StepWarning } from "../lib/approval-warnings";
import {
  type ApprovalStep,
  approverKindsOf,
  approversText,
} from "../lib/approval-steps";
import { daysText, sentenceCase } from "../lib/policies";

/** Needs putting right: amber, as Time's other warnings are. */
export function ApprovalWarning({ children }: { children: string }) {
  return (
    <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
      {children}
    </p>
  );
}

const either = new Intl.ListFormat("en-GB", { type: "disjunction" });

function conditionsText(
  { typeIds, atLeastDays }: ApprovalStep,
  typeNames: Readonly<Record<string, string>>,
) {
  const length = atLeastDays && `of at least ${daysText(atLeastDays)}`;
  if (typeIds) {
    const types = either.format(
      typeIds.map((id) => typeNames[id] ?? "another Type"),
    );
    return `Only for ${types}${length ? `, ${length}` : ""}`;
  }
  return length ? `Only for requests ${length}` : "Every request";
}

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
      {warning &&
        (warning.needed ? (
          <ApprovalWarning>{warning.text}</ApprovalWarning>
        ) : (
          <p className="text-muted-foreground">{warning.text}</p>
        ))}
    </li>
  );
}
