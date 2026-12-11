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
 * first Change after it that approved the Draft, discarded it or
 * generated another in its place, and still a Draft with none. A drafted
 * period replaced the version the last `approved` Change before it made.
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

  return generations.map(
    ({ id, fromFirstDay, toFirstDay, madeAt, madeBy, outcomes }) => {
      const made = madeAt.getTime();

      /** What has become of the Draft this Generation left for `first`. */
      function nowOf(first: string): DraftNow {
        const after = (changesOf.get(first) ?? []).find(
          (change) => change.at.getTime() > made,
        );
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
              const live = (changesOf.get(outcome.first) ?? [])
                .filter(
                  (change) =>
                    change.kind === "approved" && change.at.getTime() < made,
                )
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
