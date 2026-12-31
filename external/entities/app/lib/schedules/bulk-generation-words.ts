import type { NamedScope } from "../../data/bulk-generations.server";
import type { BulkGenerationState } from "./bulk-generations";
import { monthEnd } from "./days";
import { payPeriodLabel } from "./pay-periods";

export const bulkGenerationStateWords: Record<BulkGenerationState, string> = {
  running: "Running",
  finished: "Finished",
  stopped: "Stopped",
};

/** What a Bulk generation covers: `Every pay group of Acme Ltd`. */
export function scopeWords(scope: NamedScope) {
  switch (scope.kind) {
    case "all-legal-entities":
      return "Every legal entity";
    case "legal-entity":
      return `Every pay group of ${scope.legalEntity.legalName}`;
    case "pay-group":
      return `Every cycle of ${scope.payGroup.name} · ${scope.legalEntity.legalName}`;
  }
}

/** Its months, by their first days: `Dec 2026 – Dec 2027`, or the one. */
export function monthsWords(from: string, to: string) {
  const label = (first: string) =>
    payPeriodLabel({ first, last: monthEnd(first) }, "monthly");
  return from === to ? label(from) : `${label(from)} – ${label(to)}`;
}
