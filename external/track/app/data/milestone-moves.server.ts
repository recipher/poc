// Moving a Pay run's Milestones through their Milestone states, each move
// an `edited` Change on the Milestone, announced once it commits. Who may
// move one is `createTrackData`'s to decide: this only writes.
import type { Author } from "@poc/db";
import type { TrackEvent } from "@poc/events";
import { drainAfterWrite, type Publisher } from "@poc/events/server";
import { addChange } from "@poc/history";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type MilestoneState,
  needsReason,
  reasonMaxLength,
} from "../lib/pay-runs.ts";
import {
  milestoneFields,
  payRunMilestoneRecord,
} from "./pay-run-history.server.ts";
import { bumpPayRun } from "./pay-run-snapshot.server.ts";
import { announceMilestoneChanged } from "./track-events.server.ts";

/** What moving a Milestone did: `ok`, or why it was refused. */
export type MilestoneMove =
  | { ok: true }
  | {
      ok: false;
      failure:
        | "notPermitted"
        | "notFound"
        | "reasonRequired"
        | "reasonTooLong"
        | "offCycleArchived";
    };

/**
 * Moves the Pay run `payRunId`'s live Milestone `milestoneId` to `state`
 * as `author`, as `TrackData`'s `moveMilestone` describes, bumping the Pay
 * run's `version`, then drains its Event to `publisher`.
 */
export async function moveMilestone(
  db: Kysely<DB>,
  { author, publisher }: { author: Author; publisher: Publisher<TrackEvent> },
  payRunId: string,
  milestoneId: string,
  { state, reason }: { state: MilestoneState; reason?: string },
): Promise<MilestoneMove> {
  const kept = needsReason(state) ? (reason ?? "").trim() : null;
  if (kept === "") return { ok: false, failure: "reasonRequired" };
  if (kept && kept.length > reasonMaxLength) {
    return { ok: false, failure: "reasonTooLong" };
  }
  const move = await db
    .transaction()
    .execute(async (trx): Promise<MilestoneMove> => {
      // First, as a supersession does, so no other write to the Pay run
      // comes between this move and the snapshot it announces.
      await trx
        .selectFrom("payRuns")
        .select("id")
        .where("id", "=", payRunId)
        .forUpdate()
        .executeTakeFirst();
      const before = await trx
        .selectFrom("payRunMilestones")
        .selectAll()
        .where("id", "=", milestoneId)
        .where("payRunId", "=", payRunId)
        .where("removed", "=", false)
        .forUpdate()
        .executeTakeFirst();
      if (!before) return { ok: false, failure: "notFound" };
      // Locked while its Off-cycle is Archived, reopening included.
      const offCycle = await trx
        .selectFrom("payRuns")
        .innerJoin("offCycleCopies", "offCycleCopies.id", "payRuns.offCycleId")
        .select("offCycleCopies.archived")
        .where("payRuns.id", "=", payRunId)
        .executeTakeFirst();
      if (offCycle?.archived) return { ok: false, failure: "offCycleArchived" };
      if (before.state === state && before.reason === kept) {
        return { ok: true };
      }
      // Completed keeps its first stamp while it stays Completed.
      const completion =
        state !== "completed"
          ? { completedAt: null, completedBy: null }
          : before.state === "completed"
            ? {
                completedAt: before.completedAt,
                completedBy: before.completedBy,
              }
            : { completedAt: new Date(), completedBy: author };
      const after = await trx
        .updateTable("payRunMilestones")
        .set({
          state,
          reason: kept,
          completedAt: completion.completedAt,
          completedBy: completion.completedBy,
          version: before.version + 1,
          updatedAt: new Date(),
        })
        .where("id", "=", milestoneId)
        .returningAll()
        .executeTakeFirstOrThrow();
      await addChange(trx, {
        record: payRunMilestoneRecord,
        kind: "edited",
        by: author,
        before: milestoneFields(before),
        after: milestoneFields(after),
      });
      await bumpPayRun(trx, payRunId);
      await announceMilestoneChanged(trx, { by: author, payRunId });
      return { ok: true };
    });
  if (move.ok) await drainAfterWrite(db, publisher);
  return move;
}
