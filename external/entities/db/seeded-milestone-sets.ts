import type { MilestoneSetInput } from "../app/data/milestone-set-input.server.ts";
import { noParties, payDateMilestone } from "../app/lib/milestone-sets.ts";

/**
 * Entities' one seeded Milestone set beyond the defaults, which Granite &
 * Co Pty Ltd's Fortnightly follows (`seedSchedules`): an External one
 * whose Payroll approval, 2 days before the Pay date, and Payslips issued,
 * the day after it, are the Operations team's, so they land on that
 * team's Working days (in GB, for Granite's UK Payroll Team) as well as
 * the Pay date on the Legal Entity's (in AU).
 */
export const seededMilestoneSet: MilestoneSetInput = {
  name: "Fortnightly, operations team sign-off",
  frequency: "fortnightly",
  kind: "external",
  milestones: [
    {
      name: "Payroll approval",
      side: "before",
      days: 2,
      role: "payroll-approval",
      ...noParties(),
      operationsTeam: true,
    },
    payDateMilestone,
    {
      name: "Payslips issued",
      side: "after",
      days: 1,
      role: "payslips-issued",
      ...noParties(),
      operationsTeam: true,
    },
  ],
};
