import type { BulkGenerationCycle } from "../../data/bulk-generations.server";
import { skippedPeriodWords, type PeriodOutcome } from "./generations";
import { payPeriodContaining, payPeriodLabel } from "./pay-periods";
import { bulkRefusalWords } from "./refusals";

type OutcomeKind = PeriodOutcome["kind"];

/** How many Pay periods went each way, over some Generations. */
export type OutcomeTotals = Record<OutcomeKind, number>;

/** What became of one Cycle, in words. */
export interface ShownResult {
  payGroupId: string;
  payGroupName: string;
  legalName: string;
  cycle: string;
  outcome: string;
  /** The Pay periods its Generation skipped, each with why. */
  skipped: string[];
}

export interface BulkGenerationResultsShown {
  totals: OutcomeTotals;
  /** Those needing attention: `isProblem`. */
  problems: ShownResult[];
  others: ShownResult[];
  /** Those a stopped one hadn't come to. */
  notReached: ShownResult[];
}

/**
 * Whether a Cycle needs attention: it was refused, or its Generation skipped
 * a Pay period. One whose Pay periods had all passed has nothing to fix.
 */
export const isProblem = ({
  outcome,
  generation,
}: Pick<BulkGenerationCycle, "outcome" | "generation">) =>
  outcome === "refused" ||
  (generation?.outcomes.some(({ kind }) => kind === "skipped") ?? false);

/** What became of a Bulk generation's `cycles`, as its page shows it. */
export function bulkGenerationResultsOf(
  cycles: readonly BulkGenerationCycle[],
): BulkGenerationResultsShown {
  const shown = (some: readonly BulkGenerationCycle[]) => some.map(resultOf);
  const reached = cycles.filter(({ outcome }) => outcome !== null);
  return {
    totals: totalsOf(
      cycles.flatMap(({ generation }) => generation?.outcomes ?? []),
    ),
    problems: shown(reached.filter(isProblem)),
    others: shown(reached.filter((cycle) => !isProblem(cycle))),
    notReached: shown(cycles.filter(({ outcome }) => outcome === null)),
  };
}

function totalsOf(outcomes: readonly PeriodOutcome[]): OutcomeTotals {
  const totals = { drafted: 0, kept: 0, unchanged: 0, skipped: 0 };
  for (const { kind } of outcomes) totals[kind]++;
  return totals;
}

function resultOf(result: BulkGenerationCycle): ShownResult {
  const { cycle, structure, generation } = result;
  return {
    payGroupId: cycle.payGroupId,
    payGroupName: result.payGroupName,
    legalName: result.legalEntity.legalName,
    cycle: result.cycleName ?? "Regular",
    outcome: outcomeWords(result),
    skipped: (generation?.outcomes ?? []).flatMap((outcome) =>
      outcome.kind === "skipped"
        ? [
            skippedPeriodWords(
              payPeriodLabel(
                payPeriodContaining(structure, outcome.first),
                structure.frequency,
              ),
              outcome.reasons,
            ),
          ]
        : [],
    ),
  };
}

function outcomeWords({ outcome, refusal, generation }: BulkGenerationCycle) {
  switch (outcome) {
    case "generated":
      return totalsInWords(totalsOf(generation!.outcomes));
    case "refused":
      return bulkRefusalWords[refusal!];
    case "skipped":
      return "Skipped: its pay periods have passed, or its operations team changed.";
    case null:
      return "";
  }
}

/** `11 drafts made, 1 kept, 1 skipped`, leaving out what there's none of. */
function totalsInWords({ drafted, kept, unchanged, skipped }: OutcomeTotals) {
  return [
    drafted > 0 && `${drafted} ${drafted === 1 ? "draft" : "drafts"} made`,
    kept > 0 && `${kept} kept`,
    unchanged > 0 && `${unchanged} unchanged`,
    skipped > 0 && `${skipped} skipped`,
  ]
    .filter(Boolean)
    .join(", ");
}
