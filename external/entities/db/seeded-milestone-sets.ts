import type { MilestoneSetInput } from "../app/data/milestone-set-input.server.ts";
import {
  noParties,
  payDateMilestone,
  type Milestone,
  type MilestoneRole,
  type MilestoneSetKind,
  type MilestoneSetPool,
  type Party,
} from "../app/lib/milestone-sets.ts";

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

/** A Milestone with its gap, its Parties and its role, if it plays one. */
function milestone(
  side: "before" | "after",
  name: string,
  days: number,
  parties: Party[],
  role: MilestoneRole | null = null,
): Milestone {
  const ticked = noParties();
  for (const party of parties) ticked[party] = true;
  return { name, side, days, role, ...ticked };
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
 * A Quarterly, Half-yearly or Annual default's Milestones, as a bonus or
 * commission runs: its pool agreed `poolDays` before the input cutoff,
 * the rest as a Monthly payroll's.
 */
const occasional = (
  poolDays: number,
): Record<MilestoneSetKind, Milestone[]> => ({
  internal: [
    before("Bonus pool agreed", poolDays, ["legalEntity", "operationsTeam"]),
    before("Variable pay cutoff", 5, ["legalEntity"], "input-cutoff"),
    before("Payroll run", 2, ["legalEntity", "payrollProvider"]),
    before(
      "Approval",
      2,
      ["legalEntity", "operationsTeam"],
      "payroll-approval",
    ),
    before("Funding", 2, ["legalEntity"], "funding-due"),
    payDateMilestone,
    after("Payslips issued", 0, ["legalEntity"], "payslips-issued"),
    after("Journal posted", 2, ["legalEntity"], "journal-posted"),
  ],
  external: [
    before("Bonus pool agreed", poolDays, ["account", "operationsTeam"]),
    before(
      "Variable pay cutoff",
      5,
      ["legalEntity", "account"],
      "input-cutoff",
    ),
    before("Payroll run", 2, ["payrollProvider"]),
    before("Approval", 2, ["account", "operationsTeam"], "payroll-approval"),
    before("Funding", 2, ["legalEntity", "account"], "funding-due"),
    payDateMilestone,
    after("Payslips issued", 0, ["payrollProvider"], "payslips-issued"),
    after(
      "Journal posted",
      2,
      ["payrollProvider", "account"],
      "journal-posted",
    ),
  ],
});

/**
 * The Milestones the seed gives each default Milestone set, by pool (its
 * Pay frequency, or the Off-cycle one) and kind, in order, each gap counting toward the Pay date
 * (ADR 0051): a Pay period's payroll from its cutoff to its reporting. An
 * Internal set's Legal Entity does most of the work with its Payroll
 * provider, Recipher's own; an External set's Payroll provider runs the
 * payroll, and its Account approves and funds it. In both, the Legal
 * Entity's Operations team signs off the input and approves the payroll,
 * before the Pay date. Longer periods have more Milestones and longer
 * gaps, each within one Pay period's length. An Off-cycle's is a short
 * one-off run, its gaps well within the Off-cycle pool's 31 days.
 */
export const seededMilestones: Record<
  MilestoneSetPool,
  Record<MilestoneSetKind, Milestone[]>
> = {
  weekly: {
    internal: [
      before(
        "Timesheet cutoff",
        1,
        ["legalEntity", "operationsTeam"],
        "input-cutoff",
      ),
      before("Payroll run", 1, ["legalEntity", "payrollProvider"]),
      before(
        "Approval",
        1,
        ["legalEntity", "operationsTeam"],
        "payroll-approval",
      ),
      before("Funding", 1, ["legalEntity"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["legalEntity"], "payslips-issued"),
    ],
    external: [
      before(
        "Timesheet cutoff",
        1,
        ["legalEntity", "account", "operationsTeam"],
        "input-cutoff",
      ),
      before("Payroll run", 1, ["payrollProvider"]),
      before("Approval", 1, ["account", "operationsTeam"], "payroll-approval"),
      before("Funding", 1, ["account"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["payrollProvider"], "payslips-issued"),
    ],
  },
  fortnightly: {
    internal: [
      before(
        "Timesheet cutoff",
        2,
        ["legalEntity", "operationsTeam"],
        "input-cutoff",
      ),
      before("Payroll run", 2, ["legalEntity", "payrollProvider"]),
      before(
        "Approval",
        1,
        ["legalEntity", "operationsTeam"],
        "payroll-approval",
      ),
      before("Funding", 1, ["legalEntity"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["legalEntity"], "payslips-issued"),
      after("Pension submission", 3, ["legalEntity"], "pension-submission"),
    ],
    external: [
      before(
        "Timesheet cutoff",
        2,
        ["legalEntity", "account", "operationsTeam"],
        "input-cutoff",
      ),
      before("Payroll run", 2, ["payrollProvider"]),
      before("Approval", 1, ["account", "operationsTeam"], "payroll-approval"),
      before("Funding", 1, ["legalEntity", "account"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["payrollProvider"], "payslips-issued"),
      after("Pension submission", 3, ["payrollProvider"], "pension-submission"),
    ],
  },
  "four-weekly": {
    internal: [
      before("Variable pay cutoff", 2, ["legalEntity"], "input-cutoff"),
      before("Payroll input deadline", 2, [
        "legalEntity",
        "payrollProvider",
        "operationsTeam",
      ]),
      before("Payroll run", 2, ["legalEntity", "payrollProvider"]),
      before(
        "Approval",
        1,
        ["legalEntity", "operationsTeam"],
        "payroll-approval",
      ),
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
      before("Payroll input deadline", 2, [
        "payrollProvider",
        "operationsTeam",
      ]),
      before("Payroll run", 2, ["payrollProvider"]),
      before("Approval", 1, ["account", "operationsTeam"], "payroll-approval"),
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
      before(
        "Timesheet cutoff",
        2,
        ["legalEntity", "operationsTeam"],
        "input-cutoff",
      ),
      before("Payroll run", 2, ["legalEntity", "payrollProvider"]),
      before(
        "Approval",
        1,
        ["legalEntity", "operationsTeam"],
        "payroll-approval",
      ),
      before("Funding", 1, ["legalEntity"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["legalEntity"], "payslips-issued"),
      after("Journal posted", 2, ["legalEntity"], "journal-posted"),
    ],
    external: [
      before(
        "Timesheet cutoff",
        2,
        ["legalEntity", "account", "operationsTeam"],
        "input-cutoff",
      ),
      before("Payroll run", 2, ["payrollProvider"]),
      before("Approval", 1, ["account", "operationsTeam"], "payroll-approval"),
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
      before("Payroll input deadline", 3, [
        "legalEntity",
        "payrollProvider",
        "operationsTeam",
      ]),
      before("Payroll run", 2, ["legalEntity", "payrollProvider"]),
      before(
        "Approval",
        2,
        ["legalEntity", "operationsTeam"],
        "payroll-approval",
      ),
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
      before("Payroll input deadline", 3, [
        "payrollProvider",
        "operationsTeam",
      ]),
      before("Payroll run", 2, ["payrollProvider"]),
      before("Approval", 2, ["account", "operationsTeam"], "payroll-approval"),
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
  quarterly: occasional(10),
  "half-yearly": occasional(20),
  annually: occasional(30),
  "off-cycle": {
    internal: [
      before("Payroll run", 3, ["legalEntity", "payrollProvider"]),
      before(
        "Approval",
        2,
        ["legalEntity", "operationsTeam"],
        "payroll-approval",
      ),
      before("Funding", 1, ["legalEntity"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["legalEntity"], "payslips-issued"),
    ],
    external: [
      before("Payroll run", 3, ["payrollProvider"]),
      before("Approval", 2, ["account", "operationsTeam"], "payroll-approval"),
      before("Funding", 1, ["legalEntity", "account"], "funding-due"),
      payDateMilestone,
      after("Payslips issued", 0, ["payrollProvider"], "payslips-issued"),
    ],
  },
};
