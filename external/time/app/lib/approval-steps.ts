/**
 * The Approval steps a request passes (ADR 0126): which it needs,
 * which it's at, and whether a User may pass that one. The one place that
 * works any of it out, from what the request holds and counts: its current
 * step is never stored. Pure and client-safe.
 */
import type { Author } from "@poc/db";
import type { RequestApproval } from "@poc/events";
import {
  type ApproverKind,
  approverKinds,
  isApproverKind,
} from "@poc/fga/approvers";

import { slotsOf, type TimeOffSpan, type TimeOffState } from "./time-off.ts";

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

/** The kinds of approver a step names, but for any this Time doesn't know. */
export const approverKindsOf = ({ approvers }: ApprovalStep): ApproverKind[] =>
  approvers.map(({ kind }) => kind).filter(isApproverKind);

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
        approvers: approverKindsOf(step),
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

/** Whether passing the step the request is at leaves none, so approves it. */
export const atLastStep = (request: RequestSteps) =>
  stepsOf(request).filter(({ passed }) => !passed).length === 1;

/**
 * What an Event says of where a request's approval is: whom its current step
 * waits for, and who has passed the earlier ones, never which steps those
 * are. Only for one that's Requested. It holds passers' emails, so it isn't
 * for a browser.
 */
export const approvalOf = (
  request: RequestSteps,
): Pick<RequestApproval, "waitsFor" | "passedBy"> => ({
  waitsFor: currentStepOf(request)?.approvers ?? [],
  passedBy: request.passes.map(({ by: { id, name, email } }) => ({
    id,
    name,
    email,
  })),
});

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
  | {
      /** `toCome` before it's sent, when it waits at none. */
      standing: "waiting" | "next" | "declined" | "toCome";
      passed?: undefined;
    }
  /** The first, which whoever records it passes by that (`recordingStepsOf`). */
  | {
      standing: "recording";
      does: "approve" | "override";
      passed?: undefined;
    }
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

/**
 * The steps a request not yet sent is to pass, as a list shows them: its
 * `steps` are those to follow now, as the write copies them.
 */
export const stepsToSend = (
  request: Omit<RequestSteps, "passes">,
): StepShown[] =>
  stepsOf({ ...request, passes: [] }).map(({ approvers }) => ({
    approvers,
    standing: "toCome",
  }));

/** Who approves a request not yet sent, step by step, in a sentence. */
export const needsApprovalText = (steps: readonly StepShown[]) =>
  `Needs approval from ${steps.map(({ approvers }) => approversText(approvers)).join(", then ")}.`;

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

/** What recording Time off for a Worker does to the steps it needs. */
export interface Recording {
  /** The first it needs, where recording it leaves it or passes it. */
  first: NeededStep | undefined;
  /** What the User who records it may do with the first. */
  passing: Passing;
  /** The step it then waits at: none once it's Approved. */
  waitsAt: NeededStep | undefined;
}

/**
 * What a User who is `roles` to its Worker does by recording Time off that
 * needs `request`'s steps, none of them passed yet: passes the first, if it
 * names them, or overrides it, with a reason, and never another. Otherwise
 * it waits there. Pure, so the form may say it first.
 */
export function recordingOf(
  request: Omit<RequestSteps, "passes">,
  roles: ApproverRoles,
): Recording {
  const [first, second] = stepsOf({ ...request, passes: [] });
  const passing = passingOf({ ...request, passes: [] }, roles, "");
  return {
    first,
    passing,
    waitsAt: passing.may === "nothing" ? first : second,
  };
}

/** The steps Time off would pass, as a list shows them before it's recorded. */
export function recordingStepsOf(
  request: Omit<RequestSteps, "passes">,
  roles: ApproverRoles,
): StepShown[] {
  const { first, passing, waitsAt } = recordingOf(request, roles);
  return stepsOf({ ...request, passes: [] }).map(
    ({ index, approvers }): StepShown =>
      index === first?.index && passing.may !== "nothing"
        ? {
            approvers,
            standing: "recording",
            does: passing.may === "pass" ? "approve" : "override",
          }
        : {
            approvers,
            standing: index === waitsAt?.index ? "waiting" : "next",
          },
  );
}

/** What `recordingOf` says, in words, before it's recorded. */
export function recordingText({ first, passing, waitsAt }: Recording): string {
  if (!first) return "Recording it approves it.";
  const waits = waitsAt && approversText(waitsAt.approvers);
  switch (passing.may) {
    case "pass":
      return waits
        ? `Recording it approves step 1. It then waits for ${waits}.`
        : "Recording it approves it.";
    case "override":
      return waits
        ? `Recording it overrides step 1. It then waits for ${waits}.`
        : "Recording it overrides its only step, and approves it.";
    case "nothing":
      return `You can’t approve the first step, so it waits for ${waits}.`;
  }
}

/** What an Approver may do about adding or moving days of Approved Time off. */
export type Extending =
  | { may: "pass" | "override"; step: NeededStep | undefined }
  | { may: "nothing" };

/**
 * Whether the approval of a User who is `roles` to its Worker would alone
 * pass every step Approved Time off needs once it gains or moves days, as
 * `request`, its own copy and its days then, says: nobody passes two, so it
 * must need only one. An Administrator the step doesn't name overrides it,
 * with a reason. Who passed them before doesn't count: approval covers the
 * days it was given for.
 */
export function extendingOf(
  request: Omit<RequestSteps, "passes">,
  roles: ApproverRoles,
): Extending {
  const afresh = { ...request, passes: [] };
  const [step, ...others] = stepsOf(afresh);
  if (others.length > 0) return { may: "nothing" };
  if (!step && !roles.own) return { may: "pass", step };
  const { may } = passingOf(afresh, roles, "");
  return may === "nothing" ? { may } : { may, step };
}

/** Why Approved Time off can't gain or move days, and what to do instead. */
export const extendingRefusedText =
  "These days are already Approved, and more need every step again. Record the extra days on their own, or cancel this and record it again to move it.";

/** A request's current step, and what a User may do with it. */
export interface Deciding {
  /** Its place in the request's copy, to tell when it's another: never shown. */
  step: number | undefined;
  /** The kinds of approver it waits for. */
  waitsFor: ApproverKind[];
  /** Whether passing it approves the request (`atLastStep`). */
  last: boolean;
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
    last: atLastStep(request),
    passing: passingOf(request, roles, userId),
  };
}

/**
 * What a Change says became of a request's steps, where its state alone
 * doesn't: kept for History, by role, as a step's place shifts when one
 * falls away.
 */
export interface StepsChange {
  /**
   * What did it, where it wasn't a decision: its days were added or moved
   * or its Worker moved to another Account, its length changed, an Approver
   * recorded it, or an Administrator added or moved days of it once Approved.
   */
  why?: "started_again" | "length_changed" | "recorded" | "extended";
  /** Whether recording it passed its first step. */
  passed?: true;
  /** The kinds the step named, if an Administrator overrode it. */
  overrode?: ApproverKind[];
  /** The kinds of the steps it no longer needed at its new length. */
  noLongerNeeded?: ApproverKind[];
  /**
   * The kinds the step it then waited at named, if it still waited, and
   * this took it there. One that started again doesn't say.
   */
  waitsFor?: ApproverKind[];
  /** The move that started it again. */
  moved?: AccountMove;
}

/** A Worker's move to another Account, by the names they had then. */
export interface AccountMove {
  worker: string;
  /** `null` once Unallocated; left out for one Time doesn't hold yet. */
  account?: string | null;
}

/** What becomes of a request's steps once its days or its Worker's Account do. */
export interface StepsAfter {
  /** What then says which steps it needs: its copy, passes and days. */
  request: RequestSteps;
  /** Approved once no step is left, with nobody deciding. */
  state: "requested" | "approved";
  /** Whether that took it to another step, or it started again. */
  reached: boolean;
  /** What its History says of it: nothing where no step came or went. */
  change?: StepsChange;
}

/**
 * Whether an edit from `was` to `is` covers a half day it didn't, whatever
 * its total: that starts a request again, where a cut doesn't.
 */
export function addsDays(was: TimeOffSpan, is: TimeOffSpan) {
  const [before, after] = [slotsOf(was), slotsOf(is)];
  return after.from < before.from || after.to > before.to;
}

/**
 * What an edit to a request's dates that leaves it counting `days` does to
 * its steps: started again on the steps `toFollow` now where it adds days
 * (`addsDays`), and otherwise judged again. Pure, so a page may ask first.
 */
export const stepsAfterEdit = (
  request: RequestSteps,
  edit: { addsDays: boolean; days: number; toFollow: readonly ApprovalStep[] },
): StepsAfter =>
  edit.addsDays
    ? startedAgain(request, edit)
    : stepsAfterRecount(request, edit.days);

/** What its Worker's move does to a request: it starts again on `toFollow`. */
export const stepsAfterMove = (
  request: RequestSteps,
  move: {
    days: number;
    toFollow: readonly ApprovalStep[];
    moved: AccountMove;
  },
): StepsAfter => startedAgain(request, move);

function startedAgain(
  { typeId }: RequestSteps,
  {
    days,
    toFollow,
    moved,
  }: {
    days: number;
    toFollow: readonly ApprovalStep[];
    moved?: AccountMove;
  },
): StepsAfter {
  const request = { steps: toFollow, passes: [], typeId, days };
  return {
    request,
    state: stateAt(currentStepOf(request)),
    reached: true,
    change: { why: "started_again", ...(moved && { moved }) },
  };
}

/**
 * What counting `days`, by a cut or a Recount, does to a request's steps:
 * its approvals stay, and its conditions are judged again, so a step may
 * fall away or a skipped one apply.
 */
export function stepsAfterRecount(
  before: RequestSteps,
  days: number,
): StepsAfter {
  const request = { ...before, days };
  const [was, at] = [currentStepOf(before), currentStepOf(request)];
  const reached = was?.index !== at?.index;
  const left = stepsOf(request);
  const sameKinds = (step: NeededStep) => (other: NeededStep) =>
    !other.passed && String(other.approvers) === String(step.approvers);
  const dropped = stepsOf(before)
    .filter(({ index }) => !left.some((step) => step.index === index))
    .filter((step) => !left.some(sameKinds(step)));
  const change: StepsChange = {
    why: "length_changed",
    ...(dropped.length > 0 && {
      noLongerNeeded: approverKinds.filter((kind) =>
        dropped.some(({ approvers }) => approvers.includes(kind)),
      ),
    }),
    ...(reached && at && { waitsFor: at.approvers }),
  };
  return {
    request,
    state: stateAt(at),
    reached,
    ...((dropped.length > 0 || reached) && { change }),
  };
}

/** What saving an edit to a request would do to its steps, safe for a browser. */
export type EditPreview =
  | {
      outcome: "startsAgain";
      /** The names of those whose approvals it would lose. */
      noLongerCount: string[];
      steps: StepShown[];
    }
  /** No step is left. */
  | { outcome: "approved" }
  /** It goes on waiting: with the steps, where they aren't as they were. */
  | { outcome: "waits"; steps?: StepShown[] };

const and = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** What saving an edit that starts a request again loses, before it's saved. */
export const startsAgainText = (noLongerCount: readonly string[]) =>
  [
    "Adding or moving days starts its approvals again.",
    ...(noLongerCount.length > 0
      ? [
          `${and.format(noLongerCount.map((name) => `${name}’s`))} ${noLongerCount.length > 1 ? "approvals" : "approval"} will no longer count.`,
        ]
      : []),
  ].join(" ");

/** What an edit that turns `before` into `after` is to say of its steps. */
export function previewOf(
  before: RequestSteps,
  { request, state, change }: StepsAfter,
): EditPreview {
  if (state === "approved") return { outcome: "approved" };
  if (change?.why === "started_again") {
    return {
      outcome: "startsAgain",
      noLongerCount: [...new Set(before.passes.map(({ by }) => by.id))].map(
        (id) => before.passes.find(({ by }) => by.id === id)!.by.name,
      ),
      steps: stepsToSend(request),
    };
  }
  const places = (its: RequestSteps) =>
    String(stepsOf(its).map(({ index }) => index));
  return {
    outcome: "waits",
    ...(places(before) !== places(request) && {
      steps: stepsShownOf(request, state),
    }),
  };
}

const stateAt = (step: NeededStep | undefined) =>
  step ? "requested" : "approved";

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
