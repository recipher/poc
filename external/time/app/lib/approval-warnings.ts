/**
 * What to warn of in an Account's Approval steps, given who holds its
 * roles now. Pure and client-safe: it holds of steps not saved, too.
 */
import type { ApproverKind } from "@poc/fga/approvers";

import { type ApprovalStep, approverKindsOf } from "./approval-steps";

/**
 * Who holds each role on one Account, each person as a number. The HR team
 * is none of them: who's in it depends on the Worker.
 */
export type AccountApprovers = Record<
  Exclude<ApproverKind, "hr_team">,
  readonly number[]
>;

export interface StepWarning {
  /** Whether it needs putting right: else it's only worth knowing. */
  needed: boolean;
  text: string;
}

const roleNames = {
  workforce_manager: "Workforce managers",
  hr_manager: "HR managers",
} as const;

const either = new Intl.ListFormat("en-GB", { type: "disjunction" });

/** Who in the Account may pass `step`: its Owner holds both Account roles. */
function peopleFor(step: ApprovalStep, approvers: AccountApprovers) {
  return new Set(
    approverKindsOf(step).flatMap((kind) =>
      kind === "hr_team"
        ? []
        : [...approvers[kind], ...approvers.account_owner],
    ),
  );
}

export function stepWarningOf(
  step: ApprovalStep,
  approvers: AccountApprovers,
  accountName: string,
): StepWarning | undefined {
  const kinds = approverKindsOf(step);
  const people = peopleFor(step, approvers);
  if (kinds.includes("hr_team")) {
    return {
      needed: false,
      text: `Whether ${people.size === 0 ? "anyone" : "the HR team"} can decide it depends on the Worker’s Country.`,
    };
  }
  if (people.size === 0) {
    return {
      needed: true,
      text: "Nobody can decide this step now. Requests will wait here for an Administrator.",
    };
  }
  const empty = (["workforce_manager", "hr_manager"] as const).filter(
    (kind) => kinds.includes(kind) && approvers[kind].length === 0,
  );
  const ownerAlone = [...people].every((person) =>
    approvers.account_owner.includes(person),
  );
  return empty.length > 0 && ownerAlone
    ? {
        needed: true,
        text: `${accountName} has no ${either.format(empty.map((kind) => roleNames[kind]))}, so only the Account Owner can decide it.`,
      }
    : undefined;
}

/**
 * Whether some request would need more different people than the Account
 * has, as nobody passes two of its steps. A step naming the HR team may
 * have others, and one nobody can pass has a warning of its own, so neither
 * counts.
 */
export function tooFewPeople(
  steps: readonly ApprovalStep[],
  approvers: AccountApprovers,
): boolean {
  const counted = steps
    .filter((step) => !approverKindsOf(step).includes("hr_team"))
    .map((step) => ({ step, people: [...peopleFor(step, approvers)] }))
    .filter(({ people }) => people.length > 0);
  // A long request of each Type a step names, and of one that none does.
  const types = [
    undefined,
    ...new Set(counted.flatMap(({ step }) => step.typeIds ?? [])),
  ];
  return types.some((typeId) => {
    const needed = counted.filter(
      ({ step: { typeIds } }) =>
        typeIds === undefined ||
        (typeId !== undefined && typeIds.includes(typeId)),
    );
    return !eachHasSomeone(needed.map(({ people }) => people));
  });
}

/** Whether each can have one of its people, and nobody be had twice. */
function eachHasSomeone(
  [first, ...rest]: readonly (readonly number[])[],
  taken: readonly number[] = [],
): boolean {
  return (
    first === undefined ||
    first.some(
      (person) =>
        !taken.includes(person) && eachHasSomeone(rest, [...taken, person]),
    )
  );
}
