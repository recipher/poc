// The kinds of approver an Approval step may name (ADR 0126), safe to import
// in a browser: Time keeps them on a request's steps and in its Events, Home
// words them, and the Inbox asks FGA who each is.

/** In the order they're listed. A new one also needs a relation below. */
export const approverKinds = [
  "workforce_manager",
  "hr_manager",
  "account_owner",
  "hr_team",
] as const;

export type ApproverKind = (typeof approverKinds)[number];

/** Whether `kind` is one of ours: a newer Time may name one that isn't yet. */
export const isApproverKind = (kind: string): kind is ApproverKind =>
  (approverKinds as readonly string[]).includes(kind);

/**
 * The relation on a `worker` that a User holds to pass a step naming each
 * kind. Always look it up here and never build it from the kind: FGA refuses
 * a relation the model doesn't have.
 */
export const canApproveAs = {
  workforce_manager: "can_approve_as_workforce_manager",
  hr_manager: "can_approve_as_hr_manager",
  account_owner: "can_approve_as_account_owner",
  hr_team: "can_approve_as_hr_team",
} as const satisfies Record<ApproverKind, string>;
