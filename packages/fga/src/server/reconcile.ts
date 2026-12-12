// The hand-run reconcile (ADR 0034): puts FGA back in line with an App's
// database after drift (a hand edit, a bug). Nothing schedules it.

import { sql, type Kysely } from "kysely";

import type { Tuple } from "../model.ts";
import {
  drainTupleOutbox,
  lockEmails,
  type TupleOutboxTable,
  type TupleSource,
} from "./outbox.ts";
import type { TupleWriter } from "./writer.ts";

/** Reads tuples from FGA, as a client allowed to Read. */
export interface TupleReader {
  /** Every tuple on `object` with `relation`, all pages of them. */
  read(filter: { object: string; relation: string }): Promise<Tuple[]>;
}

/** What the reconcile needs of FGA: to Read tuples, and to write them. */
export type TupleStore = TupleReader & TupleWriter;

export interface Reconciled {
  /** How many records it enqueued, and so wrote again. */
  records: number;
  /**
   * How many `app:<type>#member` tuples, and tuples of the source's
   * `grants`, it deleted.
   */
  removed: number;
}

/** Records read and enqueued at once. */
const ENQUEUE_BATCH = 500;

/** Member emails checked, and their tuples deleted, at once. */
const MEMBER_BATCH = 40;

/** As the drain's: see `DRAIN_IDLE_LIMIT` in `outbox.ts`. */
const IDLE_LIMIT = "10s";

/**
 * Puts the App's tuples in `store` back in line with its database:
 *
 * - enqueues every record (Archived ones included) in its tuple outbox,
 *   as its trigger would, and drains it, so each record's tuples and its
 *   Owner's `app:<type>#member` are written again as its row says now;
 * - Reads every `app:<type>#member` tuple, and deletes those of Users who
 *   Own no record of the type, as the database says, and likewise every
 *   tuple of each of the source's `grants` whose User no record grants it.
 *   Each email is checked and deleted under the lock the drains take, so it
 *   never deletes a membership a concurrent drain has just written.
 *
 * Running it again changes nothing. Throws if FGA does, leaving any rows
 * it enqueued for a later drain or the sweep.
 */
export async function reconcileTuples<DB, State>(
  db: Kysely<DB>,
  store: TupleStore,
  source: TupleSource<DB, State>,
): Promise<Reconciled> {
  const outbox = db as unknown as Kysely<{ tupleOutbox: TupleOutboxTable }>;
  const ids = await source.ids(db);
  for (const batch of batches(ids, ENQUEUE_BATCH)) {
    const states = await source.read(db, batch);
    const rows = batch.flatMap((id) => {
      const state = states.get(id);
      return state === undefined
        ? []
        : [{ recordId: id, after: JSON.stringify(state) }];
    });
    if (rows.length > 0) {
      await outbox.insertInto("tupleOutbox").values(rows).execute();
    }
  }
  await drainTupleOutbox(db, store, source);

  const memberships = [
    {
      object: `app:${source.type}`,
      relation: "member",
      holding: (trx: Kysely<DB>, emails: string[]) =>
        source.owning(trx, emails),
    },
    ...(source.grants ?? []).map((grant) => ({
      object: grant.object,
      relation: grant.relation,
      holding: (trx: Kysely<DB>, emails: string[]) =>
        grant.holding(trx, emails),
    })),
  ];
  let removed = 0;
  for (const { object, relation, holding } of memberships) {
    const tuples = await store.read({ object, relation });
    const emails = [
      ...new Set(
        tuples
          .map((tuple) => tuple.user)
          .filter((user) => user.startsWith("user:"))
          .map((user) => user.slice("user:".length)),
      ),
    ];
    for (const batch of batches(emails, MEMBER_BATCH)) {
      removed += await db.transaction().execute(async (trx) => {
        await sql`set local idle_in_transaction_session_timeout = ${sql.lit(IDLE_LIMIT)}`.execute(
          trx,
        );
        await lockEmails(trx, source.type, batch);
        const held = new Set(await holding(trx, batch));
        const strays = batch.filter((email) => !held.has(email));
        if (strays.length > 0) {
          await store.write({
            writes: [],
            deletes: strays.map((email) => ({
              user: `user:${email}`,
              relation,
              object,
            })),
          });
        }
        return strays.length;
      });
    }
  }
  return { records: ids.length, removed };
}

function batches<T>(items: T[], size: number): T[][] {
  const all: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    all.push(items.slice(i, i + size));
  }
  return all;
}
