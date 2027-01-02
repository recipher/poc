import type { OutcomeTotals } from "../lib/schedules/bulk-generation-results";

/** What a Bulk generation did, over every Pay period it came to. */
export function BulkGenerationTotals({ totals }: { totals: OutcomeTotals }) {
  return (
    <section aria-label="Totals">
      <dl className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
        {(
          [
            ["Drafts made", totals.drafted],
            ["Drafts kept", totals.kept],
            ["Live unchanged", totals.unchanged],
            ["Pay periods skipped", totals.skipped],
          ] as const
        ).map(([label, total]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-semibold">{total}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
