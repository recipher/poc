// What a Pay run and its Milestones are, as the database keeps them and
// the pages show them (the Track glossary): pure, so the server and the
// browser share it.

/**
 * Which kind of Cycle a Pay run tracks: one Regular cycle's Pay period, one
 * Supplementary cycle's, or one Off-cycle.
 */
export type CycleKind = "regular" | "supplementary" | "off-cycle";

/** Each Cycle kind as a page names it. */
export const cycleKindLabels: Record<CycleKind, string> = {
  regular: "Regular",
  supplementary: "Supplementary",
  "off-cycle": "Off-cycle",
};

/** Where one Milestone of a Pay run stands: its Milestone state. */
export type MilestoneState =
  "pending" | "in-progress" | "blocked" | "completed" | "skipped";

/** Each Milestone state as a page names it. */
export const milestoneStateLabels: Record<MilestoneState, string> = {
  pending: "Pending",
  "in-progress": "In progress",
  blocked: "Blocked",
  completed: "Completed",
  skipped: "Skipped",
};

/** Every Milestone state, in the order a menu lists them. */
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
  /** When it was Completed, an ISO time, if it was. */
  completedAt: string | null;
  completedBy: { id: string; name: string; email: string } | null;
}

/** The Milestone states that need a reason: Blocked and Skipped. */
export const needsReason = (state: MilestoneState) =>
  state === "blocked" || state === "skipped";

/** The longest a Blocked or Skipped reason may be, in characters. */
export const reasonMaxLength = 200;

/** Whether a Milestone in `state` is still open: Pending, In progress or Blocked. */
export const isOpen = (state: MilestoneState) =>
  state !== "completed" && state !== "skipped";

/**
 * Where a Pay run stands, derived from its live Milestones and whether its
 * Off-cycle is Archived, and never stored.
 */
export type PayRunStatus =
  "not-started" | "in-progress" | "blocked" | "completed" | "cancelled";

/** Each Pay run status as a page names it. */
export const payRunStatusLabels: Record<PayRunStatus, string> = {
  "not-started": "Not started",
  "in-progress": "In progress",
  blocked: "Blocked",
  completed: "Completed",
  cancelled: "Cancelled",
};

/**
 * The Pay run status of a Pay run whose live Milestones are in `states`,
 * the first rule that matches winning: Completed, when every one is
 * Completed or Skipped; Cancelled, when its Off-cycle is Archived
 * (`cancelled`); Blocked, when any is Blocked; In progress, when any has
 * moved off Pending; else Not started.
 */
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

/** Whether a Pay run of `status` is active: anything but Completed or Cancelled. */
export const isActive = (status: PayRunStatus) =>
  status !== "completed" && status !== "cancelled";

/** Today's date in UTC, as `YYYY-MM-DD`, which Overdue counts from everywhere. */
export const todayUtc = () => new Date().toISOString().slice(0, 10);

/**
 * Whether a Milestone is Overdue: open, and planned before `today`, a UTC
 * date.
 */
export const isOverdue = (
  milestone: { state: MilestoneState; plannedDate: string },
  today: string,
) => isOpen(milestone.state) && milestone.plannedDate < today;
