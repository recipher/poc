import type { BulkGenerationCycle } from "../../data/bulk-generations.server";
import { addDays } from "./days";
import {
  skippedPeriodWords,
  unmadeReasonWords,
  type PeriodOutcome,
} from "./generations";
import {
  payPeriodContaining,
  payPeriodRunLabel,
  type PayPeriod,
  type PayPeriodStructure,
} from "./pay-periods";
import { bulkRefusalWords } from "./refusals";
import type { UnmadeReason } from "./schedule";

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
  /** The runs of Pay periods its Generation skipped, each with why. */
  skipped: string[];
}

/** A Country and year whose Holidays Entities doesn't hold. */
export interface MissingHolidays {
  /** `GB 2027`. */
  countryYear: string;
  /** How many Cycles it had skip a Pay period. */
  cycles: number;
}

export interface BulkGenerationResultsShown {
  totals: OutcomeTotals;
  missingHolidays: MissingHolidays[];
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
    missingHolidays: missingHolidaysOf(cycles),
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

/** Each missing Country and year once, in order. */
function missingHolidaysOf(
  cycles: readonly BulkGenerationCycle[],
): MissingHolidays[] {
  const counts = new Map<string, number>();
  for (const { generation } of cycles) {
    const missing = new Set(
      (generation?.outcomes ?? [])
        .flatMap((outcome) =>
          outcome.kind === "skipped" ? outcome.reasons : [],
        )
        .filter(({ kind }) => kind === "missing-country-year")
        .map(unmadeReasonWords),
    );
    for (const countryYear of missing) {
      counts.set(countryYear, (counts.get(countryYear) ?? 0) + 1);
    }
  }
  return [...counts.keys()]
    .sort()
    .map((countryYear) => ({ countryYear, cycles: counts.get(countryYear)! }));
}

/**
 * A line for each run of back-to-back Pay periods skipped for the same
 * reasons: `Jan – Dec 2027 · GB 2027`.
 */
function skippedRuns(
  outcomes: readonly PeriodOutcome[],
  structure: PayPeriodStructure,
): string[] {
  const runs: {
    from: PayPeriod;
    to: PayPeriod;
    reasons: UnmadeReason[];
    key: string;
  }[] = [];
  let run: (typeof runs)[number] | undefined;
  for (const outcome of outcomes) {
    if (outcome.kind !== "skipped") {
      run = undefined;
      continue;
    }
    const { reasons } = outcome;
    const period = payPeriodContaining(structure, outcome.first);
    const key = reasons.map(unmadeReasonWords).sort().join();
    if (run?.key === key && period.first === addDays(run.to.last, 1)) {
      run.to = period;
    } else {
      runs.push((run = { from: period, to: period, reasons, key }));
    }
  }
  return runs.map(({ from, to, reasons }) =>
    skippedPeriodWords(
      payPeriodRunLabel(from, to, structure.frequency),
      reasons,
    ),
  );
}

function resultOf(result: BulkGenerationCycle): ShownResult {
  const { cycle, structure, generation } = result;
  return {
    payGroupId: cycle.payGroupId,
    payGroupName: result.payGroupName,
    legalName: result.legalEntity.legalName,
    cycle: result.cycleName ?? "Regular",
    outcome: outcomeWords(result),
    skipped: skippedRuns(generation?.outcomes ?? [], structure),
  };
}

function outcomeWords({ outcome, refusal, generation }: BulkGenerationCycle) {
  switch (outcome) {
    case "generated":
      return totalsInWords(totalsOf(generation!.outcomes));
    case "refused":
      return bulkRefusalWords[refusal!];
    case "skipped":
      return "Skipped: its Pay periods have passed, or its Operations team changed.";
    case null:
      return "";
  }
}

/** `11 Drafts made, 1 kept, 1 skipped`, leaving out what there's none of. */
function totalsInWords({ drafted, kept, unchanged, skipped }: OutcomeTotals) {
  return [
    drafted > 0 && `${drafted} ${drafted === 1 ? "Draft" : "Drafts"} made`,
    kept > 0 && `${kept} kept`,
    unchanged > 0 && `${unchanged} unchanged`,
    skipped > 0 && `${skipped} skipped`,
  ]
    .filter(Boolean)
    .join(", ");
}
