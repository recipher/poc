/**
 * PROTOTYPE DATA MODEL — throwaway fixture data for the Home dashboard
 * layout, visual hierarchy, and density prototype.
 */

import type { Country } from "@poc/ui/lib/countries";

export interface VariantMeta {
  key: "A" | "B" | "C";
  name: string;
}

export const VARIANTS: readonly VariantMeta[] = [
  { key: "A", name: "Structured Cards" },
  { key: "B", name: "Editorial Briefing" },
  { key: "C", name: "Compact Command Rail" },
];

export type PersonaId =
  | "multi-hat"
  | "admin"
  | "worker"
  | "workforce-only"
  | "payroll-only"
  | "archived-accounts"
  | "owns-nothing";

export type ViewStateId = "normal" | "calm" | "loading" | "maintenance";

export interface PersonaOption {
  id: PersonaId;
  label: string;
  shortLabel: string;
  description: string;
}

export const PERSONAS: readonly PersonaOption[] = [
  {
    id: "multi-hat",
    label: "Account Owner + Worker (3 Accounts)",
    shortLabel: "Multi-hat",
    description:
      "Owns Acme UK & Northstar GmbH, Payroll manager on Veloce Srl, plus own Worker record.",
  },
  {
    id: "admin",
    label: "Administrator",
    shortLabel: "Admin",
    description:
      "Business-wide operational pulse: attention strip, 4 KPIs, Active Pay runs, Workforce changes.",
  },
  {
    id: "worker",
    label: "Single-hat Worker",
    shortLabel: "Worker",
    description:
      "Personal briefing only (no section heading): Worker bar, attention, Balances, Coming up, Timesheet.",
  },
  {
    id: "workforce-only",
    label: "Workforce manager (1 Account)",
    shortLabel: "Workforce (1)",
    description:
      "Single Account (no switcher, no section heading): Leave to decide, Who's off, Workforce snapshot.",
  },
  {
    id: "payroll-only",
    label: "Payroll manager (5 Accounts)",
    shortLabel: "Payroll (5)",
    description:
      "5 Accounts (triggers 'View all 5 Accounts' bar), EOR & Archived-parent Pay runs, Entities & Pay groups.",
  },
  {
    id: "archived-accounts",
    label: "Active Worker + Archived Accounts",
    shortLabel: "Inverted",
    description:
      "All managed Accounts are Archived: active My work promotes above collapsed read-only Account links.",
  },
  {
    id: "owns-nothing",
    label: "Owns nothing",
    shortLabel: "Empty user",
    description: "No Worker record, no Accounts, not an Administrator.",
  },
];

export const VIEW_STATES: readonly { id: ViewStateId; label: string }[] = [
  { id: "normal", label: "Typical" },
  { id: "calm", label: "All clear" },
  { id: "loading", label: "Cold start" },
  { id: "maintenance", label: "Maintenance" },
];

export type AccountRoleHat = "workforce" | "payroll";

export interface ManagedAccount {
  id: string;
  name: string;
  archived?: boolean;
  hats: readonly AccountRoleHat[];
}

export type AttentionSeverity = "critical" | "warning" | "info";

export interface AttentionItem {
  id: string;
  priority: number;
  label: string;
  detail?: string;
  href?: string;
  severity: AttentionSeverity;
  scope: "account" | "worker" | "admin";
  accountIds?: readonly string[];
  source: "copy" | "http" | "ssm";
  hat?: AccountRoleHat;
}

export interface LeaveRequestRow {
  id: string;
  workerName: string;
  type: string;
  dateRange: string;
  duration: string;
  accountId: string;
  accountName: string;
  warning?: string;
  href: string;
}

export interface WhosOffRow {
  id: string;
  workerName: string;
  type: string;
  dateRange: string;
  state: "Approved" | "Recorded";
  bucket: "today" | "upcoming";
  accountId: string;
  accountName: string;
  isSelf?: boolean;
  href: string;
}

export interface WorkforceChangeRow {
  id: string;
  workerName: string;
  date: string;
  kind: "starter" | "leaver";
  accountId?: string;
  accountTag: string;
  unallocated?: boolean;
  href: string;
}

export interface PayRunRow {
  id: string;
  payGroup: string;
  legalEntity: string;
  payDate: string;
  status: "Blocked" | "In progress" | "Not started";
  overdue?: boolean;
  nextMilestone: string;
  nextMilestoneDate: string;
  cycleKind?: "Supplementary" | "Off-cycle";
  accountId?: string;
  tag: string;
  tagKind: "account" | "eor" | "internal";
  archivedParent?: boolean;
  href: string;
}

export interface LegalEntityRow {
  id: string;
  name: string;
  country: Country;
  payGroupCount: number;
  accountId?: string;
  tag: string;
  isEor?: boolean;
  href: string;
}

export interface BalanceRow {
  id: string;
  type: string;
  remaining: string;
  unit: "days" | "hours";
  total: number;
  remainingNum: number;
  subline?: string;
}

export interface ComingUpRow {
  id: string;
  title: string;
  dateRange: string;
  duration?: string;
  kind: "Approved" | "Recorded" | "Requested" | "Holiday" | "Closure";
}

export interface TimesheetDay {
  day: string;
  status: "recorded" | "missing" | "today" | "upcoming";
  hours?: string;
}

export interface WorkerSummary {
  id: string;
  name: string;
  status: "Active" | "On leave" | "Archived";
  accountName: string;
  country: Country;
  href: string;
  balances: readonly BalanceRow[];
  comingUp: readonly ComingUpRow[];
  timesheet?: {
    mode: "Required" | "Optional";
    recordedDays: number;
    expectedDays: number;
    missingDays: number;
    todayStatus: string;
    days: readonly TimesheetDay[];
  };
}

export interface AdminKpi {
  label: string;
  value: string;
  detail: string;
  href: string;
  tone?: "default" | "warning";
  maintenanceApp?: "worker" | "account" | "entities" | "track";
}

export interface ResolvedHomeData {
  persona: PersonaId;
  viewState: ViewStateId;
  userName: string;
  isAdmin: boolean;
  ownsNothing: boolean;
  /** Non-archived accounts for switcher + quick-links */
  activeAccounts: readonly ManagedAccount[];
  /** Archived accounts (for read-only links) */
  archivedAccounts: readonly ManagedAccount[];
  /** Currently selected account id, or null for "All Accounts" */
  selectedAccountId: string | null;
  selectedAccount: ManagedAccount | null;
  /** Hats active for the current scope */
  hasWorkforceHat: boolean;
  hasPayrollHat: boolean;
  hasWorkerHat: boolean;
  /** Active My work inverted above Archived Accounts */
  invertMyWorkFirst: boolean;
  /** Top unified Needs attention items (already filtered & ordered) */
  attention: readonly AttentionItem[];
  /** Admin KPIs (admin persona only) */
  adminKpis: readonly AdminKpi[];
  /** Workforce & Time panels */
  leaveToDecide: readonly LeaveRequestRow[];
  whosOff: readonly WhosOffRow[];
  workforceSnapshot: {
    totalWorkers: number;
    onLeave: number;
    inactive: number;
    starters: readonly WorkforceChangeRow[];
    leavers: readonly WorkforceChangeRow[];
  };
  /** Entities & Track panels */
  activePayRuns: readonly PayRunRow[];
  entitiesSummary: {
    legalEntityCount: number;
    eorCount: number;
    payGroupCount: number;
    entities: readonly LegalEntityRow[];
  };
  /** Personal Worker section */
  worker: WorkerSummary | null;
  /** Admin Workforce changes (all accounts) */
  adminWorkforceChanges: {
    starters: readonly WorkforceChangeRow[];
    leavers: readonly WorkforceChangeRow[];
  };
  /** Degradation flags */
  timeLoading: boolean;
  timeMaintenance: boolean;
  maintenanceApps: readonly (
    "worker" | "account" | "entities" | "track" | "time"
  )[];
}

// ---------------------------------------------------------------------------
// Realistic fixture pools
// ---------------------------------------------------------------------------

const ACCOUNTS_MULTI: readonly ManagedAccount[] = [
  { id: "acc-acme", name: "Acme UK", hats: ["workforce", "payroll"] },
  {
    id: "acc-northstar",
    name: "Northstar GmbH",
    hats: ["workforce", "payroll"],
  },
  { id: "acc-veloce", name: "Veloce Srl", hats: ["payroll"] },
];

const ACCOUNTS_FIVE: readonly ManagedAccount[] = [
  { id: "acc-acme", name: "Acme UK", hats: ["payroll"] },
  { id: "acc-northstar", name: "Northstar GmbH", hats: ["payroll"] },
  { id: "acc-veloce", name: "Veloce Srl", hats: ["payroll"] },
  { id: "acc-nordic", name: "Nordic Cloud AB", hats: ["payroll"] },
  { id: "acc-solaris", name: "Solaris Iberia SL", hats: ["payroll"] },
];

const ACCOUNTS_ARCHIVED: readonly ManagedAccount[] = [
  {
    id: "acc-legacy-1",
    name: "Meridian Legacy Ltd",
    archived: true,
    hats: ["workforce", "payroll"],
  },
  {
    id: "acc-legacy-2",
    name: "Beacon Retail UK",
    archived: true,
    hats: ["workforce"],
  },
];

const ALL_LEAVE_TO_DECIDE: readonly LeaveRequestRow[] = [
  {
    id: "lr-1",
    workerName: "Priya Nair",
    type: "Annual leave",
    dateRange: "6–10 Jan",
    duration: "5 days",
    accountId: "acc-acme",
    accountName: "Acme UK",
    warning: "Team limit (2/2)",
    href: "/time/team/w-priya/time-off",
  },
  {
    id: "lr-2",
    workerName: "Lukas Weber",
    type: "Annual leave",
    dateRange: "13–15 Jan",
    duration: "3 days",
    accountId: "acc-northstar",
    accountName: "Northstar GmbH",
    href: "/time/team/w-lukas/time-off",
  },
  {
    id: "lr-3",
    workerName: "Hannah Brooks",
    type: "Personal time",
    dateRange: "19 Jan",
    duration: "4 hours",
    accountId: "acc-acme",
    accountName: "Acme UK",
    warning: "Balance deficit (-2h)",
    href: "/time/team/w-hannah/time-off",
  },
  {
    id: "lr-4",
    workerName: "Tomás Silva",
    type: "Annual leave",
    dateRange: "26–30 Jan",
    duration: "5 days",
    accountId: "acc-northstar",
    accountName: "Northstar GmbH",
    href: "/time/team/w-tomas/time-off",
  },
  {
    id: "lr-5",
    workerName: "Claire O'Connor",
    type: "Study leave",
    dateRange: "2–3 Feb",
    duration: "2 days",
    accountId: "acc-acme",
    accountName: "Acme UK",
    href: "/time/team/w-claire/time-off",
  },
];

const ALL_WHOS_OFF: readonly WhosOffRow[] = [
  {
    id: "wo-1",
    workerName: "Samira Patel",
    type: "Annual leave",
    dateRange: "22–29 Dec",
    state: "Approved",
    bucket: "today",
    accountId: "acc-acme",
    accountName: "Acme UK",
    href: "/time/team/w-samira/time-off",
  },
  {
    id: "wo-2",
    workerName: "Jonas Richter",
    type: "Sickness",
    dateRange: "24 Dec – open",
    state: "Recorded",
    bucket: "today",
    accountId: "acc-northstar",
    accountName: "Northstar GmbH",
    href: "/time/team/w-jonas/time-off",
  },
  {
    id: "wo-3",
    workerName: "Alex Morgan (you)",
    type: "Annual leave",
    dateRange: "29–31 Dec",
    state: "Approved",
    bucket: "upcoming",
    accountId: "acc-acme",
    accountName: "Acme UK",
    isSelf: true,
    href: "/time/team/w-alex/time-off",
  },
  {
    id: "wo-4",
    workerName: "Daniel Cho",
    type: "Parental leave",
    dateRange: "2–16 Jan",
    state: "Approved",
    bucket: "upcoming",
    accountId: "acc-acme",
    accountName: "Acme UK",
    href: "/time/team/w-daniel/time-off",
  },
  {
    id: "wo-5",
    workerName: "Freja Lindqvist",
    type: "Annual leave",
    dateRange: "5–9 Jan",
    state: "Approved",
    bucket: "upcoming",
    accountId: "acc-northstar",
    accountName: "Northstar GmbH",
    href: "/time/team/w-freja/time-off",
  },
];

const ALL_STARTERS: readonly WorkforceChangeRow[] = [
  {
    id: "st-1",
    workerName: "Elena Rossi",
    date: "5 Jan",
    kind: "starter",
    accountId: "acc-acme",
    accountTag: "Acme UK",
    href: "/worker/workers/w-elena",
  },
  {
    id: "st-2",
    workerName: "Marcus Vance",
    date: "12 Jan",
    kind: "starter",
    accountId: "acc-northstar",
    accountTag: "Northstar GmbH",
    href: "/worker/workers/w-marcus",
  },
  {
    id: "st-3",
    workerName: "Nadia Kowalski",
    date: "19 Jan",
    kind: "starter",
    accountTag: "Unallocated",
    unallocated: true,
    href: "/worker/workers/w-nadia",
  },
];

const ALL_LEAVERS: readonly WorkforceChangeRow[] = [
  {
    id: "lv-1",
    workerName: "Owen Gallagher",
    date: "31 Dec",
    kind: "leaver",
    accountId: "acc-acme",
    accountTag: "Acme UK",
    href: "/worker/workers/w-owen",
  },
  {
    id: "lv-2",
    workerName: "Katrin Bauer",
    date: "15 Jan",
    kind: "leaver",
    accountId: "acc-northstar",
    accountTag: "Northstar GmbH",
    href: "/worker/workers/w-katrin",
  },
];

const ALL_PAY_RUNS: readonly PayRunRow[] = [
  {
    id: "pr-1",
    payGroup: "UK Monthly Salaried",
    legalEntity: "Acme UK Ltd",
    payDate: "28 Dec",
    status: "Blocked",
    overdue: true,
    nextMilestone: "Approve gross-to-net",
    nextMilestoneDate: "23 Dec",
    accountId: "acc-acme",
    tag: "Acme UK",
    tagKind: "account",
    href: "/track/pay-runs/pr-1",
  },
  {
    id: "pr-2",
    payGroup: "DE Monthly",
    legalEntity: "Northstar GmbH",
    payDate: "30 Dec",
    status: "In progress",
    overdue: true,
    nextMilestone: "Submit bank file",
    nextMilestoneDate: "24 Dec",
    accountId: "acc-northstar",
    tag: "Northstar GmbH",
    tagKind: "account",
    href: "/track/pay-runs/pr-2",
  },
  {
    id: "pr-3",
    payGroup: "IT Bonus Run",
    legalEntity: "Veloce Srl",
    payDate: "5 Jan",
    status: "In progress",
    nextMilestone: "Finalise inputs",
    nextMilestoneDate: "29 Dec",
    cycleKind: "Supplementary",
    accountId: "acc-veloce",
    tag: "Veloce Srl",
    tagKind: "account",
    href: "/track/pay-runs/pr-3",
  },
  {
    id: "pr-4",
    payGroup: "UK EOR Monthly",
    legalEntity: "Recipher UK EOR",
    payDate: "25 Jan",
    status: "Not started",
    nextMilestone: "Open payroll inputs",
    nextMilestoneDate: "10 Jan",
    accountId: "acc-acme",
    tag: "Employer of record",
    tagKind: "eor",
    href: "/track/pay-runs/pr-4",
  },
  {
    id: "pr-5",
    payGroup: "Legacy Retail Wind-down",
    legalEntity: "Acme Retail Old Ltd",
    payDate: "31 Jan",
    status: "In progress",
    nextMilestone: "Issue final payslips",
    nextMilestoneDate: "28 Jan",
    cycleKind: "Off-cycle",
    accountId: "acc-acme",
    tag: "Acme UK",
    tagKind: "account",
    archivedParent: true,
    href: "/track/pay-runs/pr-5",
  },
];

const ADMIN_PAY_RUNS: readonly PayRunRow[] = [
  ...ALL_PAY_RUNS.slice(0, 3),
  {
    id: "pr-admin-4",
    payGroup: "Recipher UK Staff",
    legalEntity: "Recipher Platform Ltd",
    payDate: "25 Jan",
    status: "Not started",
    nextMilestone: "Open payroll inputs",
    nextMilestoneDate: "12 Jan",
    tag: "Internal",
    tagKind: "internal",
    href: "/track/pay-runs/pr-admin-4",
  },
  ALL_PAY_RUNS[4],
];

const ALL_LEGAL_ENTITIES: readonly LegalEntityRow[] = [
  {
    id: "le-1",
    name: "Acme UK Ltd",
    country: "GB",
    payGroupCount: 3,
    accountId: "acc-acme",
    tag: "Acme UK",
    href: "/entities/entities/le-1",
  },
  {
    id: "le-2",
    name: "Northstar GmbH",
    country: "DE",
    payGroupCount: 2,
    accountId: "acc-northstar",
    tag: "Northstar GmbH",
    href: "/entities/entities/le-2",
  },
  {
    id: "le-3",
    name: "Veloce Srl",
    country: "IT",
    payGroupCount: 2,
    accountId: "acc-veloce",
    tag: "Veloce Srl",
    href: "/entities/entities/le-3",
  },
  {
    id: "le-4",
    name: "Recipher UK EOR",
    country: "GB",
    payGroupCount: 1,
    accountId: "acc-acme",
    tag: "Employer of record",
    isEor: true,
    href: "/entities/entities/le-4",
  },
  {
    id: "le-5",
    name: "Nordic Cloud AB",
    country: "SE",
    payGroupCount: 1,
    accountId: "acc-nordic",
    tag: "Nordic Cloud AB",
    href: "/entities/entities/le-5",
  },
];

const BASE_WORKER: WorkerSummary = {
  id: "w-alex",
  name: "Alex Morgan",
  status: "Active",
  accountName: "Acme UK",
  country: "GB",
  href: "/worker/workers/w-alex",
  balances: [
    {
      id: "bal-1",
      type: "Annual leave",
      remaining: "14.5 days",
      unit: "days",
      total: 25,
      remainingNum: 14.5,
      subline: "5 booked · 2 requested",
    },
    {
      id: "bal-2",
      type: "Personal time",
      remaining: "12 hours",
      unit: "hours",
      total: 16,
      remainingNum: 12,
      subline: "4h booked",
    },
    {
      id: "bal-3",
      type: "Volunteer days",
      remaining: "2 days",
      unit: "days",
      total: 2,
      remainingNum: 2,
    },
  ],
  comingUp: [
    {
      id: "cu-1",
      title: "Boxing Day",
      dateRange: "26 Dec",
      kind: "Holiday",
    },
    {
      id: "cu-2",
      title: "Annual leave",
      dateRange: "29–31 Dec",
      duration: "3 days",
      kind: "Approved",
    },
    {
      id: "cu-3",
      title: "New Year's Day",
      dateRange: "1 Jan",
      kind: "Holiday",
    },
    {
      id: "cu-4",
      title: "Company winter closure",
      dateRange: "2 Jan",
      kind: "Closure",
    },
    {
      id: "cu-5",
      title: "Annual leave",
      dateRange: "16–17 Feb",
      duration: "2 days",
      kind: "Requested",
    },
  ],
  timesheet: {
    mode: "Required",
    recordedDays: 2,
    expectedDays: 5,
    missingDays: 2,
    todayStatus: "Not recorded yet",
    days: [
      { day: "Mon", status: "recorded", hours: "8h" },
      { day: "Tue", status: "recorded", hours: "8h" },
      { day: "Wed", status: "missing" },
      { day: "Thu", status: "missing" },
      { day: "Fri", status: "today" },
    ],
  },
};

// ---------------------------------------------------------------------------
// Resolver: builds the exact view data for (persona, viewState, accountId)
// ---------------------------------------------------------------------------

export function resolveHomeData(
  persona: PersonaId,
  viewState: ViewStateId,
  rawAccountId: string | null,
): ResolvedHomeData {
  const isCalm = viewState === "calm";
  const timeLoading = viewState === "loading";
  const timeMaintenance = viewState === "maintenance";
  const maintenanceApps: readonly (
    "worker" | "account" | "entities" | "track" | "time"
  )[] = timeMaintenance ? ["time", "track"] : [];

  if (persona === "owns-nothing") {
    return {
      persona,
      viewState,
      userName: "Jordan Lee",
      isAdmin: false,
      ownsNothing: true,
      activeAccounts: [],
      archivedAccounts: [],
      selectedAccountId: null,
      selectedAccount: null,
      hasWorkforceHat: false,
      hasPayrollHat: false,
      hasWorkerHat: false,
      invertMyWorkFirst: false,
      attention: [],
      adminKpis: [],
      leaveToDecide: [],
      whosOff: [],
      workforceSnapshot: {
        totalWorkers: 0,
        onLeave: 0,
        inactive: 0,
        starters: [],
        leavers: [],
      },
      activePayRuns: [],
      entitiesSummary: {
        legalEntityCount: 0,
        eorCount: 0,
        payGroupCount: 0,
        entities: [],
      },
      worker: null,
      adminWorkforceChanges: { starters: [], leavers: [] },
      timeLoading: false,
      timeMaintenance: false,
      maintenanceApps: [],
    };
  }

  if (persona === "admin") {
    const adminAttention: AttentionItem[] = [];
    if (timeMaintenance) {
      adminAttention.push({
        id: "att-maint",
        priority: 0,
        label: "Maintenance active: Time, Track",
        severity: "info",
        scope: "admin",
        source: "ssm",
      });
    }
    if (!isCalm) {
      adminAttention.push(
        {
          id: "att-adm-overdue",
          priority: 1,
          label: "2 Overdue Pay runs",
          href: "/track/pay-runs?overdue=yes",
          severity: "critical",
          scope: "admin",
          source: "copy",
        },
        {
          id: "att-adm-blocked",
          priority: 2,
          label: "1 Blocked Pay run",
          href: "/track/pay-runs?status=blocked",
          severity: "critical",
          scope: "admin",
          source: "copy",
        },
        {
          id: "att-adm-draft",
          priority: 3,
          label: "4 Draft Schedules awaiting approval",
          detail: "1 Out of date",
          href: "/entities/schedules",
          severity: "warning",
          scope: "admin",
          source: "http",
        },
        {
          id: "att-adm-misassigned",
          priority: 4,
          label: "3 Misassigned Workers",
          href: "/worker?misassigned",
          severity: "warning",
          scope: "admin",
          source: "copy",
        },
      );
    }

    const adminKpis: AdminKpi[] = [
      {
        label: "Active workers",
        value: "184",
        detail: "of 196 Workers",
        href: "/worker",
        maintenanceApp: "worker",
      },
      {
        label: "Open accounts",
        value: "27",
        detail: "of 31 Accounts",
        href: "/account",
        maintenanceApp: "account",
      },
      {
        label: "Legal Entities",
        value: "42",
        detail: "68 Pay groups",
        href: "/entities/entities",
        maintenanceApp: "entities",
      },
      {
        label: "Active Pay runs",
        value: isCalm ? "9" : "14",
        detail: isCalm ? "All on track" : "2 Overdue · 1 Blocked",
        href: "/track/pay-runs",
        tone: isCalm ? "default" : "warning",
        maintenanceApp: "track",
      },
    ];

    return {
      persona,
      viewState,
      userName: "Sam Taylor",
      isAdmin: true,
      ownsNothing: false,
      activeAccounts: [],
      archivedAccounts: [],
      selectedAccountId: null,
      selectedAccount: null,
      hasWorkforceHat: false,
      hasPayrollHat: false,
      hasWorkerHat: false,
      invertMyWorkFirst: false,
      attention: adminAttention,
      adminKpis,
      leaveToDecide: [],
      whosOff: [],
      workforceSnapshot: {
        totalWorkers: 0,
        onLeave: 0,
        inactive: 0,
        starters: [],
        leavers: [],
      },
      activePayRuns: isCalm ? [] : ADMIN_PAY_RUNS,
      entitiesSummary: {
        legalEntityCount: 0,
        eorCount: 0,
        payGroupCount: 0,
        entities: [],
      },
      worker: null,
      adminWorkforceChanges: isCalm
        ? { starters: [], leavers: [] }
        : { starters: ALL_STARTERS, leavers: ALL_LEAVERS },
      timeLoading,
      timeMaintenance,
      maintenanceApps,
    };
  }

  // Non-admin personas
  const activeAccounts: readonly ManagedAccount[] =
    persona === "multi-hat"
      ? ACCOUNTS_MULTI
      : persona === "workforce-only"
        ? [ACCOUNTS_MULTI[0]]
        : persona === "payroll-only"
          ? ACCOUNTS_FIVE
          : [];

  const archivedAccounts: readonly ManagedAccount[] =
    persona === "archived-accounts" ? ACCOUNTS_ARCHIVED : [];

  // Silent fallback to All Accounts when rawAccountId is invalid/not in activeAccounts
  const selectedAccount =
    activeAccounts.length >= 2 && rawAccountId
      ? (activeAccounts.find((a) => a.id === rawAccountId) ?? null)
      : null;
  const selectedAccountId = selectedAccount?.id ?? null;

  const scopedAccounts = selectedAccount ? [selectedAccount] : activeAccounts;
  const scopedIds = new Set(scopedAccounts.map((a) => a.id));

  const hasWorkforceHat = scopedAccounts.some((a) =>
    a.hats.includes("workforce"),
  );
  const hasPayrollHat = scopedAccounts.some((a) => a.hats.includes("payroll"));
  const hasWorkerHat =
    persona === "multi-hat" ||
    persona === "worker" ||
    persona === "archived-accounts";

  const invertMyWorkFirst =
    hasWorkerHat && activeAccounts.length === 0 && archivedAccounts.length > 0;

  // Build unified attention items in fixed priority order
  const attention: AttentionItem[] = [];
  if (!isCalm) {
    if (hasPayrollHat) {
      const overdueCount = ALL_PAY_RUNS.filter(
        (p) => p.overdue && p.accountId && scopedIds.has(p.accountId),
      ).length;
      const blockedCount = ALL_PAY_RUNS.filter(
        (p) =>
          p.status === "Blocked" && p.accountId && scopedIds.has(p.accountId),
      ).length;
      if (overdueCount > 0) {
        attention.push({
          id: "att-overdue-pr",
          priority: 1,
          label: `${overdueCount} Overdue Pay ${overdueCount === 1 ? "run" : "runs"}`,
          href: selectedAccountId
            ? `/track/pay-runs?overdue=yes&account=${selectedAccountId}`
            : "/track/pay-runs?overdue=yes",
          severity: "critical",
          scope: "account",
          source: "copy",
          hat: "payroll",
        });
      }
      if (blockedCount > 0) {
        attention.push({
          id: "att-blocked-pr",
          priority: 2,
          label: `${blockedCount} Blocked Pay ${blockedCount === 1 ? "run" : "runs"}`,
          href: selectedAccountId
            ? `/track/pay-runs?status=blocked&account=${selectedAccountId}`
            : "/track/pay-runs?status=blocked",
          severity: "critical",
          scope: "account",
          source: "copy",
          hat: "payroll",
        });
      }
    }

    if (hasWorkforceHat && !timeLoading && !timeMaintenance) {
      const leaveCount = ALL_LEAVE_TO_DECIDE.filter((r) =>
        scopedIds.has(r.accountId),
      ).length;
      if (leaveCount > 0) {
        attention.push({
          id: "att-leave-decide",
          priority: 3,
          label: `${leaveCount} leave ${leaveCount === 1 ? "request" : "requests"} to decide`,
          href: selectedAccountId
            ? `/time/team?decide=1&account=${selectedAccountId}`
            : "/time/team?decide=1",
          severity: "warning",
          scope: "account",
          source: "http",
          hat: "workforce",
        });
      }
      attention.push({
        id: "att-team-missing-ts",
        priority: 4,
        label: selectedAccountId
          ? `4 missing timesheet days in ${selectedAccount?.name}`
          : "9 missing timesheet days across your team",
        href: selectedAccountId
          ? `/time/team?missing=1&account=${selectedAccountId}`
          : "/time/team?missing=1",
        severity: "warning",
        scope: "account",
        source: "http",
        hat: "workforce",
      });
      if (!selectedAccountId || selectedAccountId === "acc-northstar") {
        attention.push({
          id: "att-team-open-abs",
          priority: 5,
          label: "1 open absence in your team",
          detail: "Jonas Richter",
          href: "/time/team/w-jonas/time-off",
          severity: "info",
          scope: "account",
          source: "http",
          hat: "workforce",
        });
      }
    }

    // Personal Worker items stay visible even when Account filter changes
    if (hasWorkerHat && !timeLoading && !timeMaintenance) {
      attention.push(
        {
          id: "att-own-ts",
          priority: 6,
          label: "2 missing days on your timesheet",
          href: "/time/timesheet",
          severity: "warning",
          scope: "worker",
          source: "http",
        },
        {
          id: "att-own-carryover",
          priority: 7,
          label: "3 days carry-over expire on 31 Mar",
          href: "/time/my-time-off",
          severity: "info",
          scope: "worker",
          source: "http",
        },
      );
    }
  }

  const leaveToDecide =
    !hasWorkforceHat || isCalm
      ? []
      : ALL_LEAVE_TO_DECIDE.filter((r) => scopedIds.has(r.accountId));

  const whosOff =
    !hasWorkforceHat || isCalm
      ? []
      : ALL_WHOS_OFF.filter((r) => scopedIds.has(r.accountId));

  const starters =
    !hasWorkforceHat || isCalm
      ? []
      : ALL_STARTERS.filter((s) => s.accountId && scopedIds.has(s.accountId));
  const leavers =
    !hasWorkforceHat || isCalm
      ? []
      : ALL_LEAVERS.filter((l) => l.accountId && scopedIds.has(l.accountId));

  const workerCounts: Record<
    string,
    { total: number; onLeave: number; inactive: number }
  > = {
    "acc-acme": { total: 24, onLeave: 2, inactive: 0 },
    "acc-northstar": { total: 18, onLeave: 1, inactive: 1 },
  };
  let totalWorkers = 0;
  let onLeave = 0;
  let inactive = 0;
  for (const acc of scopedAccounts) {
    if (acc.hats.includes("workforce") && workerCounts[acc.id]) {
      totalWorkers += workerCounts[acc.id].total;
      onLeave += workerCounts[acc.id].onLeave;
      inactive += workerCounts[acc.id].inactive;
    }
  }

  const activePayRuns =
    !hasPayrollHat || isCalm
      ? []
      : ALL_PAY_RUNS.filter((p) => p.accountId && scopedIds.has(p.accountId));

  const entities = !hasPayrollHat
    ? []
    : ALL_LEGAL_ENTITIES.filter(
        (e) => e.accountId && scopedIds.has(e.accountId),
      );
  const eorCount = entities.filter((e) => e.isEor).length;
  const payGroupCount = entities.reduce((sum, e) => sum + e.payGroupCount, 0);

  return {
    persona,
    viewState,
    userName: "Alex Morgan",
    isAdmin: false,
    ownsNothing: false,
    activeAccounts,
    archivedAccounts,
    selectedAccountId,
    selectedAccount,
    hasWorkforceHat,
    hasPayrollHat,
    hasWorkerHat,
    invertMyWorkFirst,
    attention,
    adminKpis: [],
    leaveToDecide,
    whosOff,
    workforceSnapshot: {
      totalWorkers,
      onLeave,
      inactive,
      starters,
      leavers,
    },
    activePayRuns,
    entitiesSummary: {
      legalEntityCount: entities.length,
      eorCount,
      payGroupCount,
      entities,
    },
    worker: hasWorkerHat
      ? isCalm
        ? {
            ...BASE_WORKER,
            comingUp: BASE_WORKER.comingUp.slice(0, 2),
            timesheet: {
              ...BASE_WORKER.timesheet!,
              recordedDays: 5,
              missingDays: 0,
              todayStatus: "Recorded (8h)",
              days: [
                { day: "Mon", status: "recorded", hours: "8h" },
                { day: "Tue", status: "recorded", hours: "8h" },
                { day: "Wed", status: "recorded", hours: "8h" },
                { day: "Thu", status: "recorded", hours: "8h" },
                { day: "Fri", status: "recorded", hours: "8h" },
              ],
            },
          }
        : BASE_WORKER
      : null,
    adminWorkforceChanges: { starters: [], leavers: [] },
    timeLoading,
    timeMaintenance,
    maintenanceApps,
  };
}
