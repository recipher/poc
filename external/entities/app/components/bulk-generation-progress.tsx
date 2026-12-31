import { cn } from "@poc/ui/lib/utils";

import type { BulkGeneration } from "../data/bulk-generations.server";
import type { BulkGenerationState } from "../lib/schedules/bulk-generations";
import { bulkGenerationStateWords } from "../lib/schedules/bulk-generation-words";

/** The bar's colour by how it stands, as Holidays' Sync has its own. */
const barColours: Record<BulkGenerationState, string> = {
  running: "bg-amber-600 dark:bg-amber-500",
  finished: "bg-green-600 dark:bg-green-500",
  stopped: "bg-destructive",
};

/** How a Bulk generation stands, and how many of its Cycles are done. */
export function BulkGenerationProgress({
  bulkGeneration: { state, cycles },
}: {
  bulkGeneration: BulkGeneration;
}) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p role="status" className="font-medium">
        {bulkGenerationStateWords[state]}
      </p>
      <div
        role="progressbar"
        aria-label="Cycles done"
        aria-valuemin={0}
        aria-valuemax={cycles.total}
        aria-valuenow={cycles.done}
        data-state={state}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn(
            "h-full transition-[width,background-color]",
            barColours[state],
          )}
          style={{ width: `${(100 * cycles.done) / cycles.total}%` }}
        />
      </div>
      <p>
        {cycles.done} of {cycles.total}{" "}
        {cycles.total === 1 ? "Cycle" : "Cycles"}
      </p>
    </div>
  );
}
