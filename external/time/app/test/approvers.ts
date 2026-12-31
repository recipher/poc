import type { ApprovalStep, ApproverRoles } from "../lib/approval-steps.ts";

/** A User called `name`, as an Author. */
export const person = (name: string) => ({
  id: `auth0|${name.toLowerCase()}`,
  name,
  email: `${name.toLowerCase()}@example.com`,
});

/** A User who is no kind of approver of a Worker. */
export const noApprover: ApproverRoles = {
  own: false,
  kinds: [],
  overrides: false,
};
export const manager: ApproverRoles = {
  ...noApprover,
  kinds: ["workforce_manager"],
};
export const hr: ApproverRoles = { ...noApprover, kinds: ["hr_manager"] };

export const byManager: ApprovalStep = {
  approvers: [{ kind: "workforce_manager" }],
};
export const byHr: ApprovalStep = { approvers: [{ kind: "hr_manager" }] };
export const managerThenHr: ApprovalStep[] = [byManager, byHr];
