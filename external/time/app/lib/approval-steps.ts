/**
 * The Approval steps a request passes (ADR 0126): which it needs,
 * which it's at, and whether a User may pass that one. The one place that
 * works any of it out, from what the request holds and counts: its current
 * step is never stored. Pure and client-safe.
 */
import type { Author } from "@poc/db";
import {
  type ApproverKind,
  approverKinds,
  isApproverKind,
} from "@poc/fga/approvers";

import type { TimeOffState } from "./time-off.ts";

/**
 * Who may pass a step, by the kind of approver: an object, so a kind that
 * needs more than its name, as an Account's own role would, can hold it.
 */
export interface StepApprover {
  /** One of `approverKinds`, or one only a newer Time knows. */
  kind: string;
}

/**
 * A step of an Approval workflow, as an Account's workflow and a request's
 * copy both store it. A request needs it only if it meets every condition
 * it has.
 */
export interface ApprovalStep {
  /** Any one of whom may pass it: at least one. */
  approvers: readonly StepApprover[];
  /** Only for these Types. */
  typeIds?: readonly string[];
  /** Only for at least so many counted days, whatever the Type's Unit. */
  atLeastDays?: number;
}

/**
 * The steps of an Account with no workflow of its own, and of a request
 * with no copy (ADR 0126): before changing them, write these into every
 * request without one.
 */
export const defaultSteps: readonly ApprovalStep[] = [
  { approvers: approverKinds.map((kind) => ({ kind })) },
];

/** Who passed a step of a request since it was made or last started again. */
export interface StepPass {
  /** The step's place in the request's copy, from 0: never shown. */
  step: number;
  by: Author;
  /** When, an ISO timestamp. */
  at: string;
  /** Why, for an Administrator's Approval override of the step. */
  overrode?: { reason: string };
}

/** All that says which steps a request needs, and which it's at. */
export interface RequestSteps {
  /** Its copy of the steps it was given: `null` reads as the default. */
  steps: readonly ApprovalStep[] | null;
  passes: readonly StepPass[];
  typeId: string;
  /** Its counted days, a Half day as half: never its hours or weeks. */
  days: number;
}

/** A step a request needs, or has passed. */
export interface NeededStep {
  /** Its place in the request's copy, from 0: never shown. */
  index: number;
  /** The kinds of approver it names, but for any this Time doesn't know. */
  approvers: ApproverKind[];
  passed?: StepPass;
}

/**
 * The steps the request needs, in order, and any it passed while it needed
 * them, each with who passed it.
 */
export function stepsOf({
  steps,
  passes,
  typeId,
  days,
}: RequestSteps): NeededStep[] {
  return (steps ?? defaultSteps).flatMap((step, index) => {
    const passed = passes.find((pass) => pass.step === index);
    const needed =
      (step.typeIds === undefined || step.typeIds.includes(typeId)) &&
      (step.atLeastDays === undefined || days >= step.atLeastDays);
    if (!needed && !passed) return [];
    return [
      {
        index,
        approvers: step.approvers
          .map(({ kind }) => kind)
          .filter(isApproverKind),
        ...(passed && { passed }),
      },
    ];
  });
}

/**
 * The step the request is at: the first it needs that nobody has passed, or
 * none once it needs no more, when it's Approved.
 */
export const currentStepOf = (request: RequestSteps): NeededStep | undefined =>
  stepsOf(request).find(({ passed }) => !passed);

/** A step as a list of a request's steps shows it, safe to send a browser. */
export type StepShown = {
  /** The kinds of approver it names. */
  approvers: ApproverKind[];
} & (
  | {
      standing: "passed";
      /** By name alone, and on which day. */
      passed: { by: string; on: string; overrode?: { reason: string } };
    }
  | { standing: "waiting" | "next" | "declined"; passed?: undefined }
);

/**
 * The steps of a request in `state`, as a list shows them: while it's
 * Requested, all it needs or has passed; once it isn't, only those it
 * passed, as the rest will never be, and the one it was Declined at.
 */
export function stepsShownOf(
  request: RequestSteps,
  state: TimeOffState,
): StepShown[] {
  const current = currentStepOf(request)?.index;
  return stepsOf(request).flatMap(
    ({ index, approvers, passed }): StepShown[] => {
      if (passed) {
        const { by, at, overrode } = passed;
        return [
          {
            approvers,
            standing: "passed",
            passed: {
              by: by.name,
              on: at.slice(0, 10),
              ...(overrode && { overrode }),
            },
          },
        ];
      }
      if (state === "requested") {
        return [
          { approvers, standing: index === current ? "waiting" : "next" },
        ];
      }
      return state === "declined" && index === current
        ? [{ approvers, standing: "declined" }]
        : [];
    },
  );
}

/** What a User is to a Worker, for passing a step of the Worker's requests. */
export interface ApproverRoles {
  /** Whether the Worker is theirs. */
  own: boolean;
  /** The kinds of approver they are. */
  kinds: readonly ApproverKind[];
  /** Whether they may override a step that doesn't name them. */
  overrides: boolean;
}

/** What a User may do with a request's current step, or why nothing. */
export type Passing =
  | { may: "pass" }
  | { may: "override"; why: WhyNot }
  | { may: "nothing"; why: "own" | WhyNot };

/** Why the step isn't a User's to pass: they passed one, or it's others'. */
type WhyNot = "passedEarlier" | "notNamed";

/**
 * What the User with `userId`, who is `roles` to its Worker, may do with
 * the step `request` is at: approve or decline it, override it, with a
 * reason, where they couldn't otherwise pass it, or nothing.
 */
export function passingOf(
  request: RequestSteps,
  roles: ApproverRoles,
  userId: string,
): Passing {
  if (roles.own) return { may: "nothing", why: "own" };
  const passedEarlier = request.passes.some(({ by }) => by.id === userId);
  const named = currentStepOf(request)?.approvers.some((kind) =>
    roles.kinds.includes(kind),
  );
  if (named && !passedEarlier) return { may: "pass" };
  const why = passedEarlier ? "passedEarlier" : "notNamed";
  return { may: roles.overrides ? "override" : "nothing", why };
}

/** A request's current step, and what a User may do with it. */
export interface Deciding {
  /** Its place in the request's copy, to tell when it's another: never shown. */
  step: number | undefined;
  /** The kinds of approver it waits for. */
  waitsFor: ApproverKind[];
  passing: Passing;
}

/** `passingOf`, with the step it's about, for a page to show. */
export function decidingOf(
  request: RequestSteps,
  roles: ApproverRoles,
  userId: string,
): Deciding {
  const at = currentStepOf(request);
  return {
    step: at?.index,
    waitsFor: at?.approvers ?? [],
    passing: passingOf(request, roles, userId),
  };
}

/**
 * What a Change says became of a request's steps, where its state alone
 * doesn't: kept for History, by role, as a step's place shifts when one
 * falls away.
 */
export interface StepsChange {
  /** The kinds the step named, if an Administrator overrode it. */
  overrode?: ApproverKind[];
  /** The kinds the step it then waited at named, if it still waited. */
  waitsFor?: ApproverKind[];
}

const approverNames: Record<ApproverKind, string> = {
  workforce_manager: "a Workforce manager",
  hr_manager: "an HR manager",
  account_owner: "the Account Owner",
  hr_team: "the HR team",
};

const either = new Intl.ListFormat("en-GB", { type: "disjunction" });

/**
 * A step's approvers by role: "a Workforce manager or an HR manager". One
 * that names nobody this Time knows is for an Administrator.
 */
export const approversText = (kinds: readonly ApproverKind[]) =>
  kinds.length === 0
    ? "an Administrator"
    : either.format(kinds.map((kind) => approverNames[kind]));

/** Why a request's current step isn't a User's to pass, in words. */
export function whyNotText(
  why: Extract<Passing, { may: "nothing" }>["why"],
  kinds: readonly ApproverKind[],
): string {
  switch (why) {
    case "own":
      return "It’s yours, so another Approver decides it.";
    case "passedEarlier":
      return "You approved an earlier step, so someone else decides this one.";
    case "notNamed":
      return `Only ${approversText(kinds)} can decide this step.`;
  }
}
