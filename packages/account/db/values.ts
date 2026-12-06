/** The values `accounts.plan` may hold, as its check constraint lists them. */
export const plans = ["Free", "Team", "Enterprise"] as const;
export type Plan = (typeof plans)[number];

/** The values `accounts.status` may hold, as its check constraint lists them. */
export const accountStatuses = ["Active", "Trial", "Churned"] as const;
export type AccountStatus = (typeof accountStatuses)[number];
