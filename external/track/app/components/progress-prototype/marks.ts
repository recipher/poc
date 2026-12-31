// PROTOTYPE, never merge to main.
import type { ProtoMilestone, ProtoRun } from "./model";

/** How one Milestone's mark is filled: its state, and red when it's late. */
export function markOf(milestone: ProtoMilestone, today: string) {
  const { state, plannedDate } = milestone;
  if (state === "completed") return "border-foreground bg-foreground";
  if (state === "skipped")
    return "border-muted-foreground bg-muted-foreground/40";
  if (state === "blocked") return "border-destructive bg-destructive";
  if (plannedDate < today) return "border-destructive bg-background";
  if (state === "in-progress") return "border-foreground bg-background";
  return "border-muted-foreground/40 bg-background";
}

/** The Pay run's names: its Pay group, then where it sits. */
export const placeOf = (run: ProtoRun, showAccount: boolean) =>
  [showAccount && run.account?.name, run.legalEntity?.name]
    .filter(Boolean)
    .join(" · ");
