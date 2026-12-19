// A Pay group's Generations as they're read back: what each did,
// and what has become of each Draft it left since.
import type { Author } from "@poc/db";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  cycleScheduleKeyOf,
  offCycleKeyOf,
  offCycleScheduleKeyOf,
  regularCycleOf,
  scheduleRecordIdOf,
  supplementaryCycleKeyOf,
} from "../lib/schedules/schedule-keys.ts";
import type { GenerationOutcome } from "../lib/schedules/generations.ts";
import type { UnmadeReason } from "../lib/schedules/schedule.ts";

/**
 * What has become of a Draft a Generation left: still a Draft (its id),
 * approved (as version `number`), discarded, or replaced by a later
 * Generation's.
 */
export type DraftNow =
  | { state: "draft"; id: string }
  | { state: "approved"; number: number }
  | { state: "discarded" }
  | { state: "replaced" };

/**
 * What a Generation did to one Pay period, by its first day: drafted it,
 * New or replacing Live version `replaces`; found it matched its Live
 * Schedule (`unchanged`) or its Draft (`kept`); or skipped it, and why.
 * A Draft it left says what has become of it since.
 */
export type GenerationPeriod = { first: string } & GenerationOutcomeNow;

/**
 * What a Generation did to one Schedule, as `GenerationPeriod` says, for a
 * Pay period or an Off-cycle.
 */
export type GenerationOutcomeNow =
  | { kind: "drafted"; replaces: number | null; now: DraftNow }
  | { kind: "kept"; now: DraftNow }
  | { kind: "unchanged" }
  | { kind: "skipped"; reasons: UnmadeReason[] };

/**
 * A Cycle's Generation as it's read back: its record, the Supplementary
 * cycle it generated, `null` for the Regular cycle, its range and its
 * Drafts now.
 */
export interface CycleGenerationListing {
  kind: "cycle";
  id: string;
  supplementaryCycleId: string | null;
  from: string;
  to: string;
  madeAt: Date;
  madeBy: Author;
  periods: GenerationPeriod[];
}

/**
 * An Off-cycle's Generation as it's read back: its record, its Off-cycle,
 * and what it did to its one Schedule, with its Draft now.
 */
export interface OffCycleGenerationListing {
  kind: "off-cycle";
  id: string;
  offCycleId: string;
  madeAt: Date;
  madeBy: Author;
  outcome: GenerationOutcomeNow;
}

/** A Generation as it's read back: a Cycle's or an Off-cycle's. */
export type GenerationListing =
  CycleGenerationListing | OffCycleGenerationListing;

/**
 * The Pay group `payGroupId`'s Generations, of every Cycle, newest first,
 * each with what
 * it did to each period, in order. What it did never changes; what has
 * become of a Draft it left is read from its period's History since: the
 * first Change after the `generated` one that made the Draft, which
 * approved it, discarded it or generated another in its place, and still
 * a Draft with none. A drafted period replaced the version the last
 * `approved` Change before its `generated` one made.
 */
export async function listGenerationsIn(
  db: Kysely<DB>,
  payGroupId: string,
): Promise<GenerationListing[]> {
  const [generations, changes, drafts] = await Promise.all([
    db
      .selectFrom("generations")
      .select([
        "id",
        "supplementaryCycleId",
        "offCycleId",
        "fromFirstDay",
        "toFirstDay",
        "madeAt",
        "madeBy",
        "outcomes",
      ])
      .where("payGroupId", "=", payGroupId)
      .orderBy("madeAt", "desc")
      .orderBy("id", "desc")
      .execute(),
    db
      .selectFrom("history")
      .select(["recordId", "kind", "at", "after"])
      .where("recordKind", "=", "schedule")
      .where("recordId", "like", `${payGroupId}/%`)
      .orderBy("version")
      .execute(),
    db
      .selectFrom("schedules")
      .select(["id", "supplementaryCycleId", "offCycleId", "periodFirstDay"])
      .where("payGroupId", "=", payGroupId)
      .where("state", "=", "draft")
      .execute(),
  ]);
  // Each of the Pay group's Schedule keys by its History record id, which
  // names its Cycle and its period, or its Off-cycle. An Off-cycle's one
  // Schedule is its slot `""`.
  const recordIdOf = (
    { supplementaryCycleId, offCycleId }: Owner,
    first: string,
  ) =>
    scheduleRecordIdOf(
      offCycleId !== null
        ? offCycleScheduleKeyOf(offCycleKeyOf(payGroupId, offCycleId))
        : cycleScheduleKeyOf(
            supplementaryCycleId === null
              ? regularCycleOf(payGroupId)
              : supplementaryCycleKeyOf(payGroupId, supplementaryCycleId),
            first,
          ),
    );
  const draftOf = new Map(
    drafts.map((row) => [recordIdOf(row, row.periodFirstDay ?? ""), row.id]),
  );
  const changesOf = new Map<string, typeof changes>();
  for (const change of changes) {
    changesOf.set(change.recordId, [
      ...(changesOf.get(change.recordId) ?? []),
      change,
    ]);
  }
  const numberOf = (after: unknown) => (after as { number: number }).number;

  // Each drafted period writes one `generated` Change, and nothing else
  // does, so the nth Generation, oldest first, to draft a period wrote its
  // nth `generated` Change. The History's own order then says what came
  // after, even when Changes share a time, as the seed's, made in one
  // transaction, do.
  const draftedSoFar = new Map<string, number>();
  const generatedOf = new Map(
    [...generations].reverse().map((generation) => {
      const generated = new Map<string, number>();
      for (const outcome of generation.outcomes) {
        const { kind } = outcome;
        const first = slotOf(outcome);
        const key = recordIdOf(generation, first);
        if (kind === "drafted") {
          draftedSoFar.set(key, (draftedSoFar.get(key) ?? 0) + 1);
        }
        if (kind === "drafted" || kind === "kept") {
          generated.set(first, draftedSoFar.get(key) ?? 0);
        }
      }
      return [generation.id, generated];
    }),
  );

  return generations.map((generation): GenerationListing => {
    const {
      id,
      supplementaryCycleId,
      offCycleId,
      fromFirstDay,
      toFirstDay,
      madeAt,
      madeBy,
      outcomes,
    } = generation;
    /**
     * The period `first`'s Changes, by version, split at the `generated`
     * one that made the Draft this Generation left: those before, and
     * those after.
     */
    function around(first: string) {
      const periodChanges = changesOf.get(recordIdOf(generation, first)) ?? [];
      const nth = generatedOf.get(id)!.get(first)!;
      let seen = 0;
      const at = periodChanges.findIndex(
        (change) => change.kind === "generated" && ++seen === nth,
      );
      return {
        before: at < 0 ? [] : periodChanges.slice(0, at),
        after: at < 0 ? [] : periodChanges.slice(at + 1),
      };
    }

    /** What has become of the Draft this Generation left for `first`. */
    function nowOf(first: string): DraftNow {
      const [after] = around(first).after;
      switch (after?.kind) {
        case undefined:
          return {
            state: "draft",
            id: draftOf.get(recordIdOf(generation, first))!,
          };
        case "approved":
          return { state: "approved", number: numberOf(after.after) };
        case "generated":
          return { state: "replaced" };
        default:
          return { state: "discarded" };
      }
    }

    /** What this Generation did to the Schedule in slot `first`, now. */
    function outcomeNow(
      outcome: GenerationOutcome,
      first: string,
    ): GenerationOutcomeNow {
      switch (outcome.kind) {
        case "drafted": {
          const live = around(first)
            .before.filter(({ kind }) => kind === "approved")
            .at(-1);
          return {
            kind: "drafted",
            replaces: live ? numberOf(live.after) : null,
            now: nowOf(first),
          };
        }
        case "kept":
          return { kind: "kept", now: nowOf(first) };
        case "unchanged":
          return { kind: "unchanged" };
        case "skipped":
          return { kind: "skipped", reasons: outcome.reasons };
      }
    }

    if (offCycleId !== null) {
      return {
        kind: "off-cycle",
        id,
        offCycleId,
        madeAt,
        madeBy,
        outcome: outcomeNow(outcomes[0]!, ""),
      };
    }
    // A Cycle's Generation has its range, and each outcome its period.
    return {
      kind: "cycle",
      id,
      supplementaryCycleId,
      from: fromFirstDay!,
      to: toFirstDay!,
      madeAt,
      madeBy,
      periods: outcomes.map((outcome) => {
        const first = slotOf(outcome);
        return { first, ...outcomeNow(outcome, first) };
      }),
    };
  });
}

/** A Generation's row's Cycle or Off-cycle. */
interface Owner {
  supplementaryCycleId: string | null;
  offCycleId: string | null;
}

/** The slot an outcome is of: its period's first day, `""` for an Off-cycle's. */
const slotOf = (outcome: GenerationOutcome) =>
  "first" in outcome ? outcome.first : "";
