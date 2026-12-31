// PROTOTYPE: made-up Pay runs, planned around today so each view has some of
// everything. Milestones follow Entities' seeded sets.
import type { CycleKind, MilestoneState, Party } from "../../lib/pay-runs";
import { addDays, type Named, type ProtoRunInput } from "./model";

type Plan = [name: string, side: string, role: string | null, offset: number];

/** By Milestone, as Entities' seeded External sets have them. */
const partiesOf: Record<string, Party[]> = {
  "Timesheet cutoff": ["legalEntity", "account", "operationsTeam"],
  "Variable pay cutoff": ["legalEntity", "account"],
  "Payroll input deadline": ["payrollProvider", "operationsTeam"],
  "Payroll run": ["payrollProvider"],
  Approval: ["account", "operationsTeam"],
  Funding: ["legalEntity", "account"],
  "Pay date": ["legalEntity"],
  "Payslips issued": ["payrollProvider"],
  "Pension submission": ["payrollProvider"],
  "Journal posted": ["payrollProvider", "account"],
};

const monthly: Plan[] = [
  ["Variable pay cutoff", "before", "input-cutoff", -10],
  ["Payroll input deadline", "before", null, -8],
  ["Payroll run", "before", null, -6],
  ["Approval", "before", "payroll-approval", -4],
  ["Funding", "before", "funding-due", -2],
  ["Pay date", "pay-date", null, 0],
  ["Payslips issued", "after", "payslips-issued", 0],
  ["Pension submission", "after", "pension-submission", 3],
  ["Journal posted", "after", "journal-posted", 5],
];
const weekly: Plan[] = [
  ["Timesheet cutoff", "before", "input-cutoff", -4],
  ["Payroll run", "before", null, -3],
  ["Approval", "before", "payroll-approval", -2],
  ["Funding", "before", "funding-due", -1],
  ["Pay date", "pay-date", null, 0],
  ["Payslips issued", "after", "payslips-issued", 0],
];
const offCycle: Plan[] = [
  ["Payroll run", "before", null, -4],
  ["Approval", "before", "payroll-approval", -2],
  ["Pay date", "pay-date", null, 0],
  ["Payslips issued", "after", "payslips-issued", 1],
];

/** The weekday on or before `iso`. */
function working(iso: string) {
  const weekday = new Date(iso).getUTCDay();
  return addDays(iso, weekday === 6 ? -1 : weekday === 0 ? -2 : 0);
}

interface Options {
  kind?: CycleKind;
  /** How many Milestones already due are still open. */
  behind?: number;
  /** How many not yet due are already Completed. */
  ahead?: number;
  /** The state of the first open one. */
  current?: MilestoneState;
}

const named = (name: string): Named => ({
  id: name.toLowerCase().replaceAll(/[^a-z]+/g, "-"),
  name,
});

function run(
  today: string,
  [account, legalEntity, payGroup]: [string, string, string],
  plan: Plan[],
  payIn: number,
  { kind = "regular", behind = 0, ahead = 0, current }: Options = {},
): ProtoRunInput {
  const payDate = working(addDays(today, payIn));
  const dates = plan.map(([, , , offset]) => working(addDays(payDate, offset)));
  const due = dates.filter((date) => date < today).length;
  const closed = Math.max(0, Math.min(plan.length, due - behind + ahead));
  const id = `${named(legalEntity).id}-${named(payGroup).id}-${payIn}`;
  return {
    id,
    account: named(account),
    legalEntity: named(legalEntity),
    payGroup: named(payGroup),
    operationsTeam: named("Northern Payroll team"),
    payrollProvider: named(
      legalEntity.endsWith("GmbH") ? "Lohnwerk" : "Paybridge",
    ),
    cycleKind: kind,
    payDate,
    milestones: plan.map(([name, side, role], position) => ({
      id: `${id}-${position}`,
      name,
      side,
      role,
      parties: partiesOf[name],
      plannedDate: dates[position]!,
      state:
        position < closed
          ? "completed"
          : position === closed && current
            ? current
            : "pending",
    })),
  };
}

const granite = (today: string): ProtoRunInput[] => {
  const uk = "Granite & Co UK Ltd";
  const ie = "Granite Ireland DAC";
  const de = "Granite Deutschland GmbH";
  const of = (entity: string, group: string): [string, string, string] => [
    "Granite & Co",
    entity,
    group,
  ];
  return [
    run(today, of(uk, "Weekly site crew"), weekly, -6),
    run(today, of(uk, "Weekly site crew"), weekly, 1, {
      behind: 1,
      current: "blocked",
    }),
    run(today, of(uk, "Weekly site crew"), weekly, 8),
    run(today, of(uk, "Monthly salaried"), monthly, 5, {
      current: "in-progress",
    }),
    run(today, of(uk, "Directors"), monthly, 5, { ahead: 1 }),
    run(today, of(uk, "Leavers' final pay"), offCycle, 6, {
      kind: "off-cycle",
    }),
    run(today, of(ie, "Monthly salaried"), monthly, -2, {
      current: "in-progress",
    }),
    run(today, of(ie, "Sales commission"), monthly, 4, {
      kind: "supplementary",
      behind: 2,
    }),
    run(today, of(ie, "Monthly salaried"), monthly, 28),
    run(today, of(de, "Angestellte"), monthly, 7, { current: "in-progress" }),
    run(today, of(de, "Werkstudenten"), monthly, 13),
    run(today, of(de, "Geschäftsführung"), monthly, 0, { ahead: 1 }),
    ...[59, 90, 120, 151].map((payIn) =>
      run(today, of(uk, "Monthly salaried"), monthly, payIn),
    ),
  ];
};

const others = (today: string): ProtoRunInput[] => [
  run(
    today,
    ["Brightside Homes", "Brightside Homes Ltd", "Care staff"],
    weekly,
    2,
    { current: "in-progress" },
  ),
  run(
    today,
    ["Brightside Homes", "Brightside Homes Ltd", "Head office"],
    monthly,
    4,
    { behind: 1 },
  ),
  run(
    today,
    ["Brightside Homes", "Brightside Homes Ltd", "Care staff"],
    weekly,
    -5,
  ),
  run(today, ["Northwind Logistics", "Northwind BV", "Drivers"], monthly, 9),
  run(today, ["Northwind Logistics", "Northwind BV", "Warehouse"], weekly, 3),
];

export const samples = {
  busy: { label: "One Account, busy", of: granite },
  several: {
    label: "Several Accounts",
    of: (today: string) => [...granite(today), ...others(today)],
  },
  one: {
    label: "One Pay group",
    of: (today: string) =>
      [-26, 5, 35, 65, 95].map((payIn) =>
        run(
          today,
          ["Brightside Homes", "Brightside Homes Ltd", "Head office"],
          monthly,
          payIn,
          payIn === 5 ? { current: "in-progress" } : {},
        ),
      ),
  },
  quiet: {
    label: "Nothing current",
    of: (today: string) =>
      [70, 100].map((payIn) =>
        run(
          today,
          ["Brightside Homes", "Brightside Homes Ltd", "Head office"],
          monthly,
          payIn,
        ),
      ),
  },
} as const;
export type SampleId = keyof typeof samples;
