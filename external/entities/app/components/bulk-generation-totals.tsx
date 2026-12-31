import type { BulkGenerationCycle } from "../data/bulk-generations.server";

/** How many Cycles a Bulk generation generated, was refused and skipped. */
export function BulkGenerationTotals({
  results,
}: {
  results: readonly BulkGenerationCycle[];
}) {
  const count = (outcome: BulkGenerationCycle["outcome"]) =>
    results.filter((result) => result.outcome === outcome).length;
  return (
    <section aria-label="Totals">
      <dl className="flex gap-6 text-sm">
        {(
          [
            ["Generated", count("generated")],
            ["Refused", count("refused")],
            ["Skipped", count("skipped")],
          ] as const
        ).map(([label, total]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-lg font-semibold">{total}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
