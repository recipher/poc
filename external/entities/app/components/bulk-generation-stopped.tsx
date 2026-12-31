import type { BulkGeneration } from "../data/bulk-generations.server";

/** What a stopped Bulk generation left undone. */
export function BulkGenerationStopped({
  bulkGeneration: { cycles },
}: {
  bulkGeneration: BulkGeneration;
}) {
  const left = cycles.total - cycles.done;
  return (
    <p className="text-sm">
      It stopped with {left} {left === 1 ? "cycle" : "cycles"} left. The drafts
      it made are kept.
    </p>
  );
}
