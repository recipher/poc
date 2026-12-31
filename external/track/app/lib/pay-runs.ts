export type CycleKind = "regular" | "supplementary" | "off-cycle";

export const cycleKindLabels: Record<CycleKind, string> = {
  regular: "Regular",
  supplementary: "Supplementary",
  "off-cycle": "Off-cycle",
};

/** PROTOTYPE: a Milestone's Parties, as Entities' Schedule Events name them. */
export const partyLabels = {
  account: "Account",
  legalEntity: "Legal entity",
  payrollProvider: "Payroll provider",
  operationsTeam: "Operations team",
} as const;
export type Party = keyof typeof partyLabels;

export type MilestoneState =
  "pending" | "in-progress" | "blocked" | "completed" | "skipped";

export const milestoneStateLabels: Record<MilestoneState, string> = {
  pending: "Pending",
  "in-progress": "In progress",
  blocked: "Blocked",
  completed: "Completed",
  skipped: "Skipped",
};

export const milestoneStates: readonly MilestoneState[] = [
  "pending",
  "in-progress",
  "blocked",
  "completed",
  "skipped",
];

/**
 * One Milestone of a Superseded snapshot, as it stood when a later Schedule
 * version superseded its version: its plan, and its Milestone state,
 * reason and completion then. A late arrival's snapshot holds the plan
 * alone, its `state` `null`.
 */
export interface VersionMilestone {
  position: number;
  name: string;
  side: string;
  role: string | null;
  plannedDate: string;
  state: MilestoneState | null;
  reason: string | null;
  completedAt: string | null;
  completedBy: { id: string; name: string; email: string } | null;
}

export const needsReason = (state: MilestoneState) =>
  state === "blocked" || state === "skipped";

export const reasonMaxLength = 200;

export const isOpen = (state: MilestoneState) =>
  state !== "completed" && state !== "skipped";

export type PayRunStatus =
  "not-started" | "in-progress" | "blocked" | "completed" | "cancelled";

export const payRunStatusLabels: Record<PayRunStatus, string> = {
  "not-started": "Not started",
  "in-progress": "In progress",
  blocked: "Blocked",
  completed: "Completed",
  cancelled: "Cancelled",
};

export function payRunStatusOf(
  states: readonly MilestoneState[],
  { cancelled = false }: { cancelled?: boolean } = {},
): PayRunStatus {
  if (states.every((state) => !isOpen(state))) return "completed";
  if (cancelled) return "cancelled";
  if (states.includes("blocked")) return "blocked";
  if (states.some((state) => state !== "pending")) return "in-progress";
  return "not-started";
}

export const isActive = (status: PayRunStatus) =>
  status !== "completed" && status !== "cancelled";

export const todayUtc = () => new Date().toISOString().slice(0, 10);

export const isOverdue = (
  milestone: { state: MilestoneState; plannedDate: string },
  today: string,
) => isOpen(milestone.state) && milestone.plannedDate < today;
