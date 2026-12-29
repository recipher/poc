// The hand-run reconcile (ADR 0034): puts FGA back in line with an App's
// database after drift (a hand edit, a bug). Nothing schedules it.

import { sql, type Kysely } from "kysely";

import type { Tuple } from "../model.ts";
import {
  drainTupleOutbox,
  lockEmails,
  membershipsOf,
  type TupleOutboxTable,
  type TupleSource,
} from "./outbox.ts";
import type { TupleWriter } from "./writer.ts";

export interface TupleReader {
  /** Every tuple on `object` with `relation`, all pages of them. */
  read(filter: { object: string; relation: string }): Promise<Tuple[]>;
}

export type TupleStore = TupleReader & TupleWriter;

export interface Reconciled {
  /** How many records it enqueued, and so wrote again. */
  records: number;
  /**
   * How many `app:<type>#member` tuples, tuples of the source's `grants`
   * and records' `coverage` links it deleted.
   */
  removed: number;
}

const ENQUEUE_BATCH = 500;
const MEMBER_BATCH = 40;
const IDLE_LIMIT = "10s";
/** Records whose links it Reads at once, a request each. */
const LINK_READS = 10;
const COVERAGE = "coverage:";

/**
 * Puts the App's tuples in `store` back in line with its database:
 *
 * - enqueues every record (Archived ones included) in its tuple outbox,
 *   as its trigger would, and drains it, so each record's tuples and its
 *   Owner's `app:<type>#member` are written again as its row says now;
 * - for a source with `linkedOnlyTo`, Reads each record's `coverage` links, and
 *   enqueues and drains those its row doesn't give, so the drain deletes
 *   them, unless the row has come to give them since;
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

  let removed = await removeStrayLinks(db, store, source, ids);
  for (const { object, relation, holding } of membershipsOf(source)) {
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

/**
 * Deletes the `coverage` links of the records `ids` that their rows don't
 * give, as a drain by a server from before links leaves behind, and says how
 * many. A record with no state to read keeps its links.
 */
async function removeStrayLinks<DB, State>(
  db: Kysely<DB>,
  store: TupleStore,
  source: TupleSource<DB, State>,
  ids: string[],
): Promise<number> {
  const { linkedOnlyTo } = source;
  if (!linkedOnlyTo) return 0;
  const outbox = db as unknown as Kysely<{ tupleOutbox: TupleOutboxTable }>;
  let removed = 0;
  for (const batch of batches(ids, ENQUEUE_BATCH)) {
    const states = [...(await source.read(db, batch))];
    for (const some of batches(states, LINK_READS)) {
      const strays = await Promise.all(
        some.map(async ([id, state]) => {
          const object = source.object?.(id, state) ?? `${source.type}:${id}`;
          const given = new Set(
            (source.related?.(id, state) ?? [])
              .filter((tuple) => tuple.relation === "coverage")
              .map((tuple) => tuple.user),
          );
          const links = await store.read({ object, relation: "coverage" });
          return links
            .filter(({ user }) => user.startsWith(COVERAGE) && !given.has(user))
            .map(({ user }) => ({
              recordId: id,
              before: JSON.stringify(
                linkedOnlyTo(state, user.slice(COVERAGE.length)),
              ),
              after: JSON.stringify(state),
            }));
        }),
      );
      const rows = strays.flat();
      if (rows.length === 0) continue;
      await outbox.insertInto("tupleOutbox").values(rows).execute();
      removed += rows.length;
    }
  }
  if (removed > 0) await drainTupleOutbox(db, store, source);
  return removed;
}

function batches<T>(items: T[], size: number): T[][] {
  const all: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    all.push(items.slice(i, i + size));
  }
  return all;
}
