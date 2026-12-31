import type { BulkGenerationCycle } from "../data/bulk-generations.server";
import { bulkRefusalWords } from "../lib/schedules/refusals";
import { supplementaryCycleIdOf } from "../lib/schedules/schedule-keys";

function outcomeWords({ outcome, refusal }: BulkGenerationCycle) {
  switch (outcome) {
    case "generated":
      return "Generated";
    case "refused":
      return bulkRefusalWords[refusal!];
    case "skipped":
      return "Skipped: its pay periods have passed.";
    case null:
      return "Not reached";
  }
}

/** What became of each Cycle a Bulk generation covers. */
export function BulkGenerationResults({
  results,
}: {
  results: readonly BulkGenerationCycle[];
}) {
  return (
    <ul aria-label="Cycles" className="flex flex-col divide-y text-sm">
      {results.map((result) => (
        <li
          key={`${result.cycle.payGroupId}/${supplementaryCycleIdOf(result.cycle) ?? ""}`}
          className="flex flex-col py-2"
        >
          <span className="font-medium">{result.cycleName ?? "Regular"}</span>
          <span className="text-muted-foreground">
            {result.payGroupName} · {result.legalEntity.legalName}
          </span>
          <span>{outcomeWords(result)}</span>
        </li>
      ))}
    </ul>
  );
}
