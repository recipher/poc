import type {
  BulkGeneration,
  NamedScope,
} from "../data/bulk-generations.server";
import { monthEnd } from "../lib/schedules/days";
import { payPeriodLabel } from "../lib/schedules/pay-periods";
import { whenFormat } from "../lib/when-format";

function scopeWords(scope: NamedScope) {
  switch (scope.kind) {
    case "all-legal-entities":
      return "Every legal entity";
    case "legal-entity":
      return `Every pay group of ${scope.legalEntity.legalName}`;
    case "pay-group":
      return `Every cycle of ${scope.payGroup.name} · ${scope.legalEntity.legalName}`;
  }
}

const monthLabel = (first: string) =>
  payPeriodLabel({ first, last: monthEnd(first) }, "monthly");

/** What a Bulk generation covers, its months, and who started it and when. */
export function BulkGenerationScope({
  bulkGeneration: { scope, fromMonth, toMonth, startedBy, startedAt },
}: {
  bulkGeneration: BulkGeneration;
}) {
  return (
    <div className="flex flex-col text-sm">
      <p className="font-medium">{scopeWords(scope)}</p>
      <p>
        {monthLabel(fromMonth)} – {monthLabel(toMonth)}
      </p>
      <p className="text-muted-foreground">
        Started by {startedBy.name}, {whenFormat.format(startedAt)}
      </p>
    </div>
  );
}
