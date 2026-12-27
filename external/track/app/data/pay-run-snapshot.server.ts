// A Pay run whole, as Track's Events carry it for other Apps' Copies: its
// row, its live Milestones and its derived status, at its `version`. A Copy
// keeps the highest `version` it has heard, so every write that changes
// anything here locks the Pay run, bumps its `version` and announces it
// (`track-events.server.ts`), all in one transaction. The Pay run's own
// Changes carry that `version` too, with gaps where only a Milestone or its
// Supplementary cycle or Off-cycle changed.
import type { PayRunRecord } from "@poc/events";
import { sql, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { payRunStatusOf } from "../lib/pay-runs.ts";
import {
  liveMilestones,
  type MilestoneRow,
} from "./pay-run-listings.server.ts";

/** At most this many Pay runs' Milestones to a query. */
const chunkSize = 1000;

/**
 * Every Pay run whole, in id order, or only the one `payRunId` names. More
 * than one query: run it in a transaction that keeps writes out, by the
 * Pay run's lock or by reading at one moment.
 */
export async function payRunSnapshots(
  trx: Transaction<DB>,
  payRunId?: string,
): Promise<PayRunRecord[]> {
  const rows = await trx
    .selectFrom("payRuns")
    .leftJoin(
      "supplementaryCycleCopies",
      "supplementaryCycleCopies.id",
      "payRuns.supplementaryCycleId",
    )
    .leftJoin("offCycleCopies", "offCycleCopies.id", "payRuns.offCycleId")
    .select([
      "payRuns.id",
      "payRuns.payGroupId",
      "payRuns.cycleKind",
      "payRuns.payDate",
      "payRuns.version",
      "supplementaryCycleCopies.archived as supplementaryCycleArchived",
      "offCycleCopies.archived as offCycleArchived",
    ])
    .$if(payRunId !== undefined, (query) =>
      query.where("payRuns.id", "=", payRunId!),
    )
    .orderBy("payRuns.id")
    .execute();
  const byPayRun = new Map<string, MilestoneRow[]>();
  for (let start = 0; start < rows.length; start += chunkSize) {
    const ids = rows.slice(start, start + chunkSize).map(({ id }) => id);
    for (const milestone of await liveMilestones(trx, ids)) {
      const held = byPayRun.get(milestone.payRunId);
      if (held) held.push(milestone);
      else byPayRun.set(milestone.payRunId, [milestone]);
    }
  }
  return rows.map((row) => {
    const { supplementaryCycleArchived, offCycleArchived, ...payRun } = row;
    const milestones = byPayRun.get(payRun.id) ?? [];
    return {
      ...payRun,
      status: payRunStatusOf(
        milestones.map(({ state }) => state),
        { cancelled: offCycleArchived === true },
      ),
      cycleArchived: [supplementaryCycleArchived, offCycleArchived].includes(
        true,
      ),
      milestones: milestones.map(
        ({ id, name, plannedDate, state, position }) => ({
          id,
          name,
          plannedDate,
          state,
          position,
        }),
      ),
    };
  });
}

/** The Pay run `payRunId` whole, which the caller's transaction has locked. */
export async function payRunSnapshot(
  trx: Transaction<DB>,
  payRunId: string,
): Promise<PayRunRecord> {
  const [payRun] = await payRunSnapshots(trx, payRunId);
  if (!payRun) throw new Error(`Track holds no Pay run ${payRunId}`);
  return payRun;
}

/**
 * Bumps the `version` of the Pay run `payRunId`, for a write that changes
 * its Milestones or whether its cycle is Archived, not its own row.
 */
export async function bumpPayRun(trx: Transaction<DB>, payRunId: string) {
  await trx
    .updateTable("payRuns")
    .set((eb) => ({
      version: eb("version", "+", 1),
      updatedAt: new Date(),
    }))
    .where("id", "=", payRunId)
    .execute();
}

/**
 * Keeps any other write about the Supplementary cycle or Off-cycle `cycleId`
 * waiting until this transaction ends. Its Schedules and its own Events
 * arrive in any order, even at once, and neither row may exist yet to lock:
 * unlocked, each could miss the other, and its Pay run be announced as if it
 * weren't Archived. Take it before the Pay run's own lock.
 */
export async function lockCycle(trx: Transaction<DB>, cycleId: string) {
  await sql`select pg_advisory_xact_lock(hashtextextended(${cycleId}, 0))`.execute(
    trx,
  );
}
