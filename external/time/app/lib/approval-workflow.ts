/**
 * An Account's own Approval workflow (ADR 0126) as Approvals shows and edits
 * it: its steps in words, as they're edited, and whether they may be saved,
 * which the save asks again. Pure and client-safe.
 */
import {
  type ApproverKind,
  isApproverKind,
  approversText,
} from "@poc/fga/approvers";
import type { SubmissionMessages } from "@poc/ui/react-router";

import { type ApprovalStep, approverKindsOf } from "./approval-steps.ts";
import { anyOf } from "./listed.ts";
import { daysText } from "./policies.ts";

export const mostSteps = 5;

/** The longest length a step may ask for: a Leave year's days. */
export const mostStepDays = 366;

/** What's wrong with one step, by the part to put right. */
export interface StepProblems {
  approvers?: string;
  atLeastDays?: string;
  typeIds?: string;
}

export function stepProblems({
  approvers,
  atLeastDays,
  typeIds,
}: ApprovalStep): StepProblems {
  return {
    ...((approvers.length === 0 ||
      !approvers.every(({ kind }) => isApproverKind(kind))) && {
      approvers: "Choose at least one kind of Approver.",
    }),
    ...(atLeastDays !== undefined &&
      !(
        Number.isInteger(atLeastDays) &&
        atLeastDays >= 1 &&
        atLeastDays <= mostStepDays
      ) && {
        atLeastDays: `Say how many days, from 1 to ${mostStepDays}.`,
      }),
    ...(typeIds?.length === 0 && { typeIds: "Choose at least one Type." }),
  };
}

/** What's wrong with the steps together, whatever is with each. */
export function workflowProblem(
  steps: readonly ApprovalStep[],
): string | undefined {
  if (steps.length > mostSteps)
    return `There can be ${mostSteps} Approval steps at most.`;
  return steps.some(
    ({ typeIds, atLeastDays }) =>
      typeIds === undefined && atLeastDays === undefined,
  )
    ? undefined
    : "At least one Approval step must have no conditions, so that every request is approved by someone.";
}

export const maySaveSteps = (steps: readonly ApprovalStep[]) =>
  workflowProblem(steps) === undefined &&
  steps.every((step) => Object.keys(stepProblems(step)).length === 0);

/** One change to an Account's Approval workflow, as its History shows it. */
export interface ApprovalWorkflowChange {
  id: string;
  /** Whoever made it, by name alone. */
  by: string;
  /** An ISO timestamp. */
  at: string;
  did: "setUp" | "changed" | "wentBack";
  /** The steps it left, `null` for the default's. */
  steps: readonly ApprovalStep[] | null;
}

/** What saving from Approvals answers. */
export type SaveWorkflowFormResult = { ok: true } | { error: string };

/** A step as it's being edited, whose fields may not make one yet. */
export interface DraftStep {
  /** Its own while it's edited, so moving it keeps its fields and focus. */
  key: number;
  kinds: readonly ApproverKind[];
  /** As typed, or `undefined` where its length doesn't matter. */
  atLeastDays: string | undefined;
  typeIds: readonly string[] | undefined;
}

export const draftOf = (step: ApprovalStep, key: number): DraftStep => ({
  key,
  kinds: approverKindsOf(step),
  atLeastDays: step.atLeastDays?.toString(),
  typeIds: step.typeIds,
});

/** The step a draft stands for: `NaN` days for what isn't a whole number. */
export const stepOf = ({
  kinds,
  atLeastDays,
  typeIds,
}: DraftStep): ApprovalStep => ({
  approvers: kinds.map((kind) => ({ kind })),
  ...(typeIds && { typeIds }),
  ...(atLeastDays !== undefined && {
    atLeastDays: /^\d+$/.test(atLeastDays) ? Number(atLeastDays) : NaN,
  }),
});

/** When a request needs the step, as a card says it. */
export function conditionsText(
  { typeIds, atLeastDays }: ApprovalStep,
  typeNames: Readonly<Record<string, string>>,
) {
  const length = atLeastDays && `of at least ${daysText(atLeastDays)}`;
  if (typeIds) {
    const types = anyOf(typeIds.map((id) => typeNames[id] ?? "another Type"));
    return `Only for ${types}${length ? `, ${length}` : ""}`;
  }
  return length ? `Only for requests ${length}` : "Every request";
}

/** Steps in one line, as History says what a change left. */
export const stepsText = (
  steps: readonly ApprovalStep[],
  typeNames: Readonly<Record<string, string>>,
) =>
  steps
    .map((step) => {
      const who = approversText(approverKindsOf(step));
      return step.typeIds || step.atLeastDays
        ? `${who} (${conditionsText(step, typeNames).replace(/^Only/, "only")})`
        : who;
    })
    .join(", then ");

/** What saving an Account's steps, or going back to the default, says. */
export const workflowToasts = (submitted: FormData): SubmissionMessages =>
  submitted.get("intent") === "use-default"
    ? {
        saved: "Went back to the default",
        failed:
          "Couldn’t go back to the default: something went wrong. Try again.",
        failedIn: "dialog",
      }
    : {
        saved: "Saved the Approval steps",
        failed:
          "Couldn’t save the Approval steps: something went wrong. Try again.",
      };
