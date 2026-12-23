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
