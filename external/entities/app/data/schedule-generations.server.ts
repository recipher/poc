// A Pay group's Generations as they're read back (#540): what each did,
// and what has become of each Draft it left since.
import type { Author } from "@poc/db";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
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
export type GenerationPeriod =
  | { first: string; kind: "drafted"; replaces: number | null; now: DraftNow }
  | { first: string; kind: "kept"; now: DraftNow }
  | { first: string; kind: "unchanged" }
  | { first: string; kind: "skipped"; reasons: UnmadeReason[] };

/** A Generation as it's read back: its record, and its Drafts now. */
export interface GenerationListing {
  id: string;
  from: string;
  to: string;
  madeAt: Date;
  madeBy: Author;
  periods: GenerationPeriod[];
}

/**
 * The Pay group `payGroupId`'s Generations, newest first, each with what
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
      .select(["id", "periodFirstDay"])
      .where("payGroupId", "=", payGroupId)
      .where("state", "=", "draft")
      .execute(),
  ]);
  const draftOf = new Map(drafts.map((row) => [row.periodFirstDay, row.id]));
  const changesOf = new Map<string, typeof changes>();
  for (const change of changes) {
    const first = change.recordId.slice(payGroupId.length + 1);
    changesOf.set(first, [...(changesOf.get(first) ?? []), change]);
  }
  const numberOf = (after: unknown) => (after as { number: number }).number;

  // Each drafted period writes one `generated` Change, and nothing else
  // does, so the nth Generation, oldest first, to draft a period wrote its
  // nth `generated` Change. The History's own order then says what came
  // after, even when Changes share a time, as the seed's, made in one
  // transaction, do.
  const draftedSoFar = new Map<string, number>();
  const generatedOf = new Map(
    [...generations].reverse().map(({ id, outcomes }) => {
      const generated = new Map<string, number>();
      for (const { first, kind } of outcomes) {
        if (kind === "drafted") {
          draftedSoFar.set(first, (draftedSoFar.get(first) ?? 0) + 1);
        }
        if (kind === "drafted" || kind === "kept") {
          generated.set(first, draftedSoFar.get(first) ?? 0);
        }
      }
      return [id, generated];
    }),
  );

  return generations.map(
    ({ id, fromFirstDay, toFirstDay, madeAt, madeBy, outcomes }) => {
      /**
       * The period `first`'s Changes, by version, split at the `generated`
       * one that made the Draft this Generation left: those before, and
       * those after.
       */
      function around(first: string) {
        const periodChanges = changesOf.get(first) ?? [];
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
            return { state: "draft", id: draftOf.get(first)! };
          case "approved":
            return { state: "approved", number: numberOf(after.after) };
          case "generated":
            return { state: "replaced" };
          default:
            return { state: "discarded" };
        }
      }

      return {
        id,
        from: fromFirstDay,
        to: toFirstDay,
        madeAt,
        madeBy,
        periods: outcomes.map((outcome): GenerationPeriod => {
          switch (outcome.kind) {
            case "drafted": {
              const live = around(outcome.first)
                .before.filter(({ kind }) => kind === "approved")
                .at(-1);
              return {
                ...outcome,
                kind: "drafted",
                replaces: live ? numberOf(live.after) : null,
                now: nowOf(outcome.first),
              };
            }
            case "kept":
              return { ...outcome, kind: "kept", now: nowOf(outcome.first) };
            case "unchanged":
              return { first: outcome.first, kind: "unchanged" };
            case "skipped":
              return outcome;
          }
        }),
      };
    },
  );
}
