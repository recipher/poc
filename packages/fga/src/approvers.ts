// The kinds of approver an Approval step may name (ADR 0126), safe to import
// in a browser: Time keeps them on a request's steps and in its Events, Home
// shows who a request waits for, and the Inbox asks FGA who each is.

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

/** Each kind in words: any `one` of them, and `all` of them. */
export const approverNames: Record<ApproverKind, { one: string; all: string }> =
  {
    workforce_manager: {
      one: "a Workforce manager",
      all: "Workforce managers",
    },
    hr_manager: { one: "an HR manager", all: "HR managers" },
    account_owner: { one: "the Account Owner", all: "the Account Owner" },
    hr_team: { one: "the HR team", all: "the HR team" },
  };

const either = new Intl.ListFormat("en-GB", { type: "disjunction" });

/**
 * Who may pass a step that names `kinds`: "a Workforce manager or an HR
 * manager". One that names no kind known here is for an Administrator.
 */
export const approversText = (kinds: readonly ApproverKind[]) =>
  kinds.length === 0
    ? "an Administrator"
    : either.format(kinds.map((kind) => approverNames[kind].one));
