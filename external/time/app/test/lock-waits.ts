import { type Kysely, sql } from "kysely";
import { expect } from "vitest";

import type { DB } from "../../db/types.ts";
import { lockWorker } from "../data/time-off-core.server.ts";

/** Waits until `count` of the database's transactions wait for a lock, as `db` sees it. */
export const waitingForLocks = (db: Kysely<DB>, count: number) =>
  expect
    .poll(async () => {
      const { rows } = await sql`
        select distinct pid from pg_locks
        where not granted and pid in
          (select pid from pg_stat_activity where datname = current_database())
      `.execute(db);
      return rows.length;
    })
    .toBe(count);

/** What `begin` comes to, the Workers' locks held through `db` until it does. */
export const atWorkers = <R>(
  db: Kysely<DB>,
  workerIds: readonly string[],
  begin: () => Promise<R>,
): Promise<R> =>
  db.transaction().execute(async (trx) => {
    for (const id of workerIds) await lockWorker(trx, id);
    return begin();
  });

/**
 * What `first` and `second` come to, `second` begun while `first` waits for
 * the Worker's lock, held through `db`, each holding what it locks before it.
 */
export async function queued<A, B>(
  db: Kysely<DB>,
  workerId: string,
  first: () => Promise<A>,
  second: () => Promise<B>,
) {
  const both = await atWorkers(db, [workerId], async () => {
    const one = first();
    await waitingForLocks(db, 1);
    const other = second();
    await waitingForLocks(db, 2);
    return { one, other };
  });
  return Promise.all([both.one, both.other]);
}
