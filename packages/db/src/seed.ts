import type { Kysely } from "kysely";

/**
 * An App's seed: upserts its rows, so running it again puts them back to
 * the seed's values and leaves other rows alone.
 */
export type Seed<DB> = (db: Kysely<DB>) => Promise<void>;

/** Runs `seed` in one transaction: it applies whole or not at all. */
export async function runSeed<DB>(
  db: Kysely<DB>,
  seed: Seed<DB>,
): Promise<void> {
  await db.transaction().execute((trx) => seed(trx));
}
