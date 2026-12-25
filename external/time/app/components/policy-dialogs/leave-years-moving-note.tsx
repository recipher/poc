import type { LeaveYearsMoving } from "../../lib/use-leave-years-moving";
import { AmberNote } from "./dialog-parts";

/**
 * How many Workers' Leave years saving would move, and what happens to them
 * (ADR 0106): a note, never a refusal, with no figures for each.
 */
export function LeaveYearsMovingNote({ counting, workers }: LeaveYearsMoving) {
  if (counting) {
    return (
      <p className="text-xs text-muted-foreground">
        Counting the Workers this moves…
      </p>
    );
  }
  if (!workers) return null;
  return (
    <AmberNote>
      This moves the Leave years of{" "}
      {workers === 1 ? "1 Worker" : `${workers} Workers`}. Leave years that have
      ended stay as they are. The time between the last of those and the new
      start gives a share of the Allowance, and anything left of it carries
      over.
    </AmberNote>
  );
}
