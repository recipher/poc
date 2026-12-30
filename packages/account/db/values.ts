/** The values `accounts.plan` may hold, as its check constraint lists them. */
export const plans = ["Free", "Team", "Enterprise"] as const;
export type Plan = (typeof plans)[number];

/** The values `accounts.status` may hold, as its check constraint lists them. */
export const accountStatuses = ["Active", "Trial", "Churned"] as const;
export type AccountStatus = (typeof accountStatuses)[number];

/**
 * The Account roles an Account member may hold, as `account_members.roles`'
 * check constraint lists them: each is the FGA relation of the same name on
 * the Account (ADR 0062).
 */
export const accountRoles = [
  "payroll_manager",
  "workforce_manager",
  "hr_manager",
] as const;
export type AccountRole = (typeof accountRoles)[number];
