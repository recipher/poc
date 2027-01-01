import { Moment } from "@poc/ui/components/moment";
import { RecordHeader } from "@poc/ui/patterns/record-header";

import type { BulkGeneration } from "../data/bulk-generations.server";
import {
  monthsWords,
  scopeWords,
} from "../lib/schedules/bulk-generation-words";

/** What a Bulk generation covers, its months, and who started it and when. */
export function BulkGenerationHeader({
  bulkGeneration: { scope, fromMonth, toMonth, startedBy, startedAt },
}: {
  bulkGeneration: BulkGeneration;
}) {
  return (
    <RecordHeader
      title="Bulk generation"
      details={[
        { label: "Covers", value: scopeWords(scope) },
        { label: "Months", value: monthsWords(fromMonth, toMonth) },
        {
          label: "Started by",
          value: (
            <>
              {startedBy.name}, <Moment at={startedAt} />
            </>
          ),
        },
      ]}
    />
  );
}
