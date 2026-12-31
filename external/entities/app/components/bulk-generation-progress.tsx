import type { BulkGeneration } from "../data/bulk-generations.server";

const stateWords = {
  running: "Running",
  finished: "Finished",
  stopped: "Stopped",
} satisfies Record<BulkGeneration["state"], string>;

/** How a Bulk generation stands, and how many of its Cycles are done. */
export function BulkGenerationProgress({
  bulkGeneration: { state, cycles },
}: {
  bulkGeneration: BulkGeneration;
}) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p role="status" className="font-medium">
        {stateWords[state]}
      </p>
      <div
        role="progressbar"
        aria-label="Cycles done"
        aria-valuemin={0}
        aria-valuemax={cycles.total}
        aria-valuenow={cycles.done}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full bg-primary transition-[width]"
          style={{ width: `${(100 * cycles.done) / cycles.total}%` }}
        />
      </div>
      <p>
        {cycles.done} of {cycles.total}{" "}
        {cycles.total === 1 ? "cycle" : "cycles"}
      </p>
    </div>
  );
}
