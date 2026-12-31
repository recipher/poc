// A Bulk generation's words for itself: what it was started for, how it
// stands, and what became of each Cycle it covers.
import { isoFrom, partsOf } from "./days";
import type { GenerateRefusal } from "../../data/schedule-generation.server";

/** What a User chose to generate for: every Cycle of it. */
export type BulkGenerationScope =
  | { kind: "all-legal-entities" }
  | { kind: "legal-entity"; legalEntityId: string }
  | { kind: "pay-group"; payGroupId: string };

export type BulkGenerationState = "running" | "finished" | "stopped";

/**
 * What became of a Cycle: `skipped` once its Pay periods had all passed, or
 * whoever generated the rest no longer managed its Legal Entity.
 */
export type BulkCycleOutcome = "generated" | "refused" | "skipped";

/** Why a Cycle was refused: `unexpected` for an error, which is logged. */
export type BulkRefusal = GenerateRefusal | "unexpected";

/** A run of months, each by its first day. */
export interface Months {
  from: string;
  to: string;
}

/**
 * The months every schedulable Pay period starts in, from `today`'s, which
 * also stands for a current one that began earlier, to the end of next
 * calendar year (`schedulablePayPeriods`).
 */
export function schedulableMonths(today: string): Months {
  const { year, month } = partsOf(today);
  return { from: isoFrom(year, month, 1), to: isoFrom(year + 1, 12, 1) };
}
