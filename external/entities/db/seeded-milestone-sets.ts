import {
  payDateMilestone,
  type Milestone,
  type MilestoneRole,
  type MilestoneSetKind,
  type Parties,
} from "../app/lib/milestone-sets.ts";
import type { PayFrequency } from "../app/lib/pay-groups.ts";

type Party = keyof Parties;

/** A Milestone with its gap, its Parties and its role, if it plays one. */
function milestone(
  side: "before" | "after",
  name: string,
  days: number,
  parties: Party[],
  role: MilestoneRole | null = null,
): Milestone {
  return {
    name,
    side,
    days,
    role,
    legalEntity: parties.includes("legalEntity"),
    account: parties.includes("account"),
    payrollProvider: parties.includes("payrollProvider"),
  };
}

const before = (
  name: string,
  days: number,
  parties: Party[],
  role?: MilestoneRole,
) => milestone("before", name, days, parties, role);

const after = (
  name: string,
  days: number,
  parties: Party[],
  role?: MilestoneRole,
) => milestone("after", name, days, parties, role);

/**
 * The Milestones the seed gives each default Milestone set, by Pay
 * frequency and kind, in order, each gap counting toward the Pay date
 * (ADR 0051): a Pay period's payroll from its cutoff to its reporting. An
 * Internal set's Legal Entity does most of the work with its Payroll
 * provider, Recipher's own; an External set's Payroll provider runs the
 * payroll, and its Account approves and funds it. Longer periods have more
 * Milestones and longer gaps, each within one Pay period's length.
 */
export const seededMilestones: Record<
  PayFrequency,
  Record<MilestoneSetKind, Milestone[]>
> = {
  weekly: {
    internal: [
      before("Timesheet cutoff", 1, ["legalEntity"], "input-cutoff"),
      before("Payroll run", 1, ["legalEntity", "payrollProvider"]),
      before("Approval", 1, ["legalEntity"], "payroll-approval"),
      before("Funding", 1, ["legalEntity"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["legalEntity"], "payslips-issued"),
    ],
    external: [
      before("Timesheet cutoff", 1, ["legalEntity", "account"], "input-cutoff"),
      before("Payroll run", 1, ["payrollProvider"]),
      before("Approval", 1, ["account"], "payroll-approval"),
      before("Funding", 1, ["account"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["payrollProvider"], "payslips-issued"),
    ],
  },
  fortnightly: {
    internal: [
      before("Timesheet cutoff", 2, ["legalEntity"], "input-cutoff"),
      before("Payroll run", 2, ["legalEntity", "payrollProvider"]),
      before("Approval", 1, ["legalEntity"], "payroll-approval"),
      before("Funding", 1, ["legalEntity"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["legalEntity"], "payslips-issued"),
      after("Pension submission", 3, ["legalEntity"], "pension-submission"),
    ],
    external: [
      before("Timesheet cutoff", 2, ["legalEntity", "account"], "input-cutoff"),
      before("Payroll run", 2, ["payrollProvider"]),
      before("Approval", 1, ["account"], "payroll-approval"),
      before("Funding", 1, ["legalEntity", "account"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["payrollProvider"], "payslips-issued"),
      after("Pension submission", 3, ["payrollProvider"], "pension-submission"),
    ],
  },
  "four-weekly": {
    internal: [
      before("Variable pay cutoff", 2, ["legalEntity"], "input-cutoff"),
      before("Payroll input deadline", 2, ["legalEntity", "payrollProvider"]),
      before("Payroll run", 2, ["legalEntity", "payrollProvider"]),
      before("Approval", 1, ["legalEntity"], "payroll-approval"),
      before("Funding", 2, ["legalEntity"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["legalEntity"], "payslips-issued"),
      after("Pension submission", 3, ["legalEntity"], "pension-submission"),
      after("Journal posted", 2, ["legalEntity"], "journal-posted"),
    ],
    external: [
      before(
        "Variable pay cutoff",
        2,
        ["legalEntity", "account"],
        "input-cutoff",
      ),
      before("Payroll input deadline", 2, ["payrollProvider"]),
      before("Payroll run", 2, ["payrollProvider"]),
      before("Approval", 1, ["account"], "payroll-approval"),
      before("Funding", 2, ["legalEntity", "account"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["payrollProvider"], "payslips-issued"),
      after("Pension submission", 3, ["payrollProvider"], "pension-submission"),
      after(
        "Journal posted",
        2,
        ["payrollProvider", "account"],
        "journal-posted",
      ),
    ],
  },
  "semi-monthly": {
    internal: [
      before("Timesheet cutoff", 2, ["legalEntity"], "input-cutoff"),
      before("Payroll run", 2, ["legalEntity", "payrollProvider"]),
      before("Approval", 1, ["legalEntity"], "payroll-approval"),
      before("Funding", 1, ["legalEntity"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["legalEntity"], "payslips-issued"),
      after("Journal posted", 2, ["legalEntity"], "journal-posted"),
    ],
    external: [
      before("Timesheet cutoff", 2, ["legalEntity", "account"], "input-cutoff"),
      before("Payroll run", 2, ["payrollProvider"]),
      before("Approval", 1, ["account"], "payroll-approval"),
      before("Funding", 1, ["legalEntity", "account"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["payrollProvider"], "payslips-issued"),
      after(
        "Journal posted",
        2,
        ["payrollProvider", "account"],
        "journal-posted",
      ),
    ],
  },
  monthly: {
    internal: [
      before("Variable pay cutoff", 2, ["legalEntity"], "input-cutoff"),
      before("Payroll input deadline", 3, ["legalEntity", "payrollProvider"]),
      before("Payroll run", 2, ["legalEntity", "payrollProvider"]),
      before("Approval", 2, ["legalEntity"], "payroll-approval"),
      before("Funding", 2, ["legalEntity"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["legalEntity"], "payslips-issued"),
      after("Pension submission", 3, ["legalEntity"], "pension-submission"),
      after("Tax filing", 2, ["legalEntity"], "tax-filing"),
      after("Journal posted", 2, ["legalEntity"], "journal-posted"),
      after("Reconciliation", 3, ["legalEntity"]),
    ],
    external: [
      before(
        "Variable pay cutoff",
        2,
        ["legalEntity", "account"],
        "input-cutoff",
      ),
      before("Payroll input deadline", 3, ["payrollProvider"]),
      before("Payroll run", 2, ["payrollProvider"]),
      before("Approval", 2, ["account"], "payroll-approval"),
      before("Funding", 2, ["legalEntity", "account"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["payrollProvider"], "payslips-issued"),
      after("Pension submission", 3, ["payrollProvider"], "pension-submission"),
      after("Tax filing", 2, ["payrollProvider"], "tax-filing"),
      after(
        "Journal posted",
        2,
        ["payrollProvider", "account"],
        "journal-posted",
      ),
      after("Reconciliation", 3, ["account"]),
    ],
  },
};
