// Running a started Bulk generation: each of its Cycles in a transaction of
// its own, in which it holds the Bulk generation's row lock, then the Pay
// group's. Anything else that takes both must take them in that order.
import { newId, type Author } from "@poc/db";
import {
  bulkGenerationEndedDetailType,
  entitiesSource,
  type EntitiesEvent,
} from "@poc/events";
import { addToOutbox, drainOutbox, type Publisher } from "@poc/events/server";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { isProblem } from "../lib/schedules/bulk-generation-results.ts";
import type { BulkRefusal } from "../lib/schedules/bulk-generations.ts";
import type { PeriodOutcome } from "../lib/schedules/generations.ts";
import {
  regularCycleOf,
  supplementaryCycleKeyOf,
  type CycleKey,
} from "../lib/schedules/schedule-keys.ts";
import { generateInBulkIn } from "./schedule-generation.server.ts";

/**
 * How long a launch may run: its Lambda's limit. One still running then was
 * cut off, and counts as stopped.
 */
const cutOffAfter = sql`interval '15 minutes'`;

/**
 * How long a launch goes on to another Cycle: short of `cutOffAfter` by more
 * than any one Cycle takes. Its Lambda begins after `launched_at`, so stops
 * itself before its own limit too.
 */
const outOfTimeAfter = sql`interval '14 minutes'`;

/** Whether a Bulk generation's latest launch has run out of time. */
export const cutOff = sql<boolean>`(bulk_generations.state = 'running' and bulk_generations.launched_at <= now() - ${cutOffAfter})`;

/** When one that was cut off stopped. */
export const cutOffAt = sql<Date>`bulk_generations.launched_at + ${cutOffAfter}`;

/** One launch of a Bulk generation: its `id`, and which launch of it. */
export interface LaunchedBulkGeneration {
  id: string;
  launch: number;
}

/**
 * Runs the Bulk generation `launched` names: generates each Cycle that has
 * no outcome yet, one after the other, then marks it finished, or stopped if
 * it runs out of time first (`outOfTimeAfter`). A Cycle's Generation is saved
 * with its outcome. One that's refused, or fails with an error, which is
 * logged, is recorded, and the next begins. It leaves off, changing nothing
 * more, once the Bulk generation isn't running under this launch: it ended,
 * was cut off or was launched again.
 *
 * Ending it announces `Bulk generation ended`, in the same transaction. With
 * a `publisher` the outbox is drained before this returns; without one, or
 * should that fail, which is logged, the Event waits for the sweep.
 */
export async function runBulkGeneration(
  db: Kysely<DB>,
  launched: LaunchedBulkGeneration,
  { publisher }: { publisher?: Publisher<EntitiesEvent> } = {},
): Promise<void> {
  while (await runNextCycle(db, launched));
  if (!publisher) return;
  try {
    await drainOutbox(db, publisher);
  } catch (error) {
    console.error(
      `Bulk generation ${launched.id}'s Events weren't all published; the sweep will publish the rest.`,
      error,
    );
  }
}

/** Generates its next Cycle, or ends it: whether there may be more. */
async function runNextCycle(
  db: Kysely<DB>,
  launched: LaunchedBulkGeneration,
): Promise<boolean> {
  const taken: { cycle?: RemainingCycle } = {};
  try {
    return await db.transaction().execute(async (trx) => {
      const held = await holdLaunch(trx, launched);
      if (!held) return false;
      const next = await nextCycle(trx, launched.id);
      if (!next || held.outOfTime) {
        const outcome = next ? "stopped" : "finished";
        await endBulkGeneration(trx, launched.id, outcome);
        await announceEnded(trx, launched.id, held.startedBy, outcome);
        return false;
      }
      taken.cycle = next;
      const generated = await generateInBulkIn(
        trx,
        held.startedBy,
        next.cycle,
        next,
        launched.id,
      );
      await settle(
        trx,
        launched.id,
        next,
        generated.ok
          ? { outcome: "generated", generationId: generated.value.id }
          : generated.failure === "allPassed"
            ? { outcome: "skipped" }
            : { outcome: "refused", refusal: generated.failure },
      );
      return true;
    });
  } catch (error) {
    const { cycle } = taken;
    if (!cycle) throw error;
    console.error(
      `Bulk generation ${launched.id} failed on a Cycle of Pay group ${cycle.cycle.payGroupId}`,
      error,
    );
    // In a transaction of its own, as the error undid the Cycle's.
    return db.transaction().execute(async (trx) => {
      if (!(await holdLaunch(trx, launched))) return false;
      await settle(trx, launched.id, cycle, {
        outcome: "refused",
        refusal: "unexpected",
      });
      return true;
    });
  }
}

/**
 * Takes the Bulk generation's row lock in `trx`, and says who started it and
 * whether `launched` has run out of time, or is `undefined` once it isn't
 * running under `launched`.
 */
async function holdLaunch(
  trx: Transaction<DB>,
  { id, launch }: LaunchedBulkGeneration,
): Promise<{ startedBy: Author; outOfTime: boolean } | undefined> {
  return trx
    .selectFrom("bulkGenerations")
    .select([
      "startedBy",
      sql<boolean>`launched_at <= now() - ${outOfTimeAfter}`.as("outOfTime"),
    ])
    .where("id", "=", id)
    .where("launch", "=", launch)
    .where("state", "=", "running")
    .where(sql<boolean>`not ${cutOff}`)
    .forUpdate()
    .executeTakeFirst();
}

interface RemainingCycle {
  position: number;
  cycle: CycleKey;
  from: string;
  to: string;
}

async function nextCycle(
  trx: Transaction<DB>,
  id: string,
): Promise<RemainingCycle | undefined> {
  const row = await trx
    .selectFrom("bulkGenerationCycles")
    .select([
      "position",
      "payGroupId",
      "supplementaryCycleId",
      "fromFirstDay",
      "toFirstDay",
    ])
    .where("bulkGenerationId", "=", id)
    .where("outcome", "is", null)
    .orderBy("position")
    .limit(1)
    .executeTakeFirst();
  return (
    row && {
      position: row.position,
      cycle:
        row.supplementaryCycleId === null
          ? regularCycleOf(row.payGroupId)
          : supplementaryCycleKeyOf(row.payGroupId, row.supplementaryCycleId),
      from: row.fromFirstDay,
      to: row.toFirstDay,
    }
  );
}

async function settle(
  trx: Transaction<DB>,
  id: string,
  { position }: RemainingCycle,
  outcome:
    | { outcome: "generated"; generationId: string }
    | { outcome: "refused"; refusal: BulkRefusal }
    | { outcome: "skipped" },
) {
  await trx
    .updateTable("bulkGenerationCycles")
    .set(outcome)
    .where("bulkGenerationId", "=", id)
    .where("position", "=", position)
    .where("outcome", "is", null)
    .execute();
}

/** Ends the Bulk generation in `trx`, which holds its row lock. */
async function endBulkGeneration(
  trx: Transaction<DB>,
  id: string,
  state: "finished" | "stopped",
) {
  await trx
    .updateTable("bulkGenerations")
    .set({ state, endedAt: sql<Date>`now()` })
    .where("id", "=", id)
    .execute();
}

/**
 * Adds to the outbox, in `trx`, that the Bulk generation `by` started has
 * finished or stopped itself, with an id of its own, since one may do both.
 * One that was cut off or couldn't be launched announces nothing.
 */
async function announceEnded(
  trx: Transaction<DB>,
  id: string,
  by: Author,
  outcome: "finished" | "stopped",
) {
  const rows = await trx
    .selectFrom("bulkGenerationCycles as covered")
    .leftJoin("generations", "generations.id", "covered.generationId")
    .select(["covered.outcome", "covered.generationId", "generations.outcomes"])
    .where("covered.bulkGenerationId", "=", id)
    .execute();
  const problems = rows.filter(({ outcome, generationId, outcomes }) =>
    isProblem({
      outcome,
      generation:
        generationId === null
          ? null
          : { id: generationId, outcomes: outcomes as PeriodOutcome[] },
    }),
  );
  await addToOutbox(trx, {
    source: entitiesSource,
    detailType: bulkGenerationEndedDetailType,
    detail: {
      id: newId(),
      by,
      bulkGenerationId: id,
      outcome,
      cycles: {
        total: rows.length,
        done: rows.filter(({ outcome }) => outcome !== null).length,
        problems: problems.length,
      },
    },
  } satisfies EntitiesEvent);
}

/**
 * Marks the Bulk generation stopped, its launch having failed: unless it's
 * no longer running under `launched`.
 */
export async function stopUnlaunched(
  db: Kysely<DB>,
  launched: LaunchedBulkGeneration,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    if (await holdLaunch(trx, launched)) {
      await endBulkGeneration(trx, launched.id, "stopped");
    }
  });
}

/** Marks stopped, in `trx`, the User `userId`'s running one that was cut off. */
export async function stopCutOff(
  trx: Transaction<DB>,
  userId: string,
): Promise<void> {
  await trx
    .updateTable("bulkGenerations")
    .set({ state: "stopped", endedAt: cutOffAt })
    .where(sql<string>`started_by ->> 'id'`, "=", userId)
    .where(cutOff)
    .execute();
}
