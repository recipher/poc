import type { BulkGeneration } from "../data/bulk-generations.server";
import {
  monthsWords,
  scopeWords,
} from "../lib/schedules/bulk-generation-words";
import { whenFormat } from "../lib/when-format";

/** What a Bulk generation covers, its months, and who started it and when. */
export function BulkGenerationScope({
  bulkGeneration: { scope, fromMonth, toMonth, startedBy, startedAt },
}: {
  bulkGeneration: BulkGeneration;
}) {
  return (
    <div className="flex flex-col text-sm">
      <p className="font-medium">{scopeWords(scope)}</p>
      <p>{monthsWords(fromMonth, toMonth)}</p>
      <p className="text-muted-foreground">
        Started by {startedBy.name}, {whenFormat.format(startedAt)}
      </p>
    </div>
  );
}
