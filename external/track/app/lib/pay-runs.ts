export type CycleKind = "regular" | "supplementary" | "off-cycle";

export const cycleKindLabels: Record<CycleKind, string> = {
  regular: "Regular",
  supplementary: "Supplementary",
  "off-cycle": "Off-cycle",
};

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
  /**
   * The kinds of its Parties, `null` when Track didn't know them. Missing
   * from a snapshot taken before Track kept them.
   */
  parties?: string[] | null;
  state: MilestoneState | null;
  reason: string | null;
  completedAt: string | null;
  completedBy: { id: string; name: string; email: string } | null;
}

export const needsReason = (state: MilestoneState) =>
  state === "blocked" || state === "skipped";

export const reasonMaxLength = 200;

export const reasonMessages = {
  reasonRequired: "Enter a reason",
  reasonTooLong: `Keep the reason to ${reasonMaxLength} characters or fewer`,
} as const;

/** What's wrong with a Blocked or Skipped reason, for the browser and the server alike. */
export function reasonFailure(
  reason: string,
): keyof typeof reasonMessages | undefined {
  const { length } = reason.trim();
  if (length === 0) return "reasonRequired";
  return length > reasonMaxLength ? "reasonTooLong" : undefined;
}

/** The same, in words, said in the browser before it's sent. */
export function checkReason({ reason = "" }: Record<string, string>): {
  reason?: string;
} {
  const failure = reasonFailure(reason);
  return failure ? { reason: reasonMessages[failure] } : {};
}

export const isOpen = (state: MilestoneState) =>
  state !== "completed" && state !== "skipped";

/** Every status, which the shared `PayRunStatusBadge` labels and colours. */
export const payRunStatuses = [
  "not-started",
  "in-progress",
  "blocked",
  "completed",
  "cancelled",
] as const;

export type PayRunStatus = (typeof payRunStatuses)[number];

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
