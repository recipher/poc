import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * What `read` reads, all as it was at one moment, so that a Transfer moving
 * meanwhile never has one status beside another's History. Ask FGA before
 * it: it holds a connection until it's done.
 */
export const snapshot = <T>(
  db: Kysely<DB>,
  read: (trx: Transaction<DB>) => Promise<T>,
): Promise<T> =>
  db
    .transaction()
    .setIsolationLevel("repeatable read")
    .setAccessMode("read only")
    .execute(read);
