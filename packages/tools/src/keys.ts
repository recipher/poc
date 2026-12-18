// `@poc/tools/keys`: the keys an App's Tools that act have done something
// for, so each does it once. Server-only, for an App with a database.

import { sql, type ColumnType, type Kysely } from "kysely";
import type { Migration } from "kysely/migration";

/**
 * The keys table's migration: creates the App's `tool_keys` table, for an
 * App to put in its own migrations under its own name:
 *
 * ```ts
 * "2027010100_create_time_tool_keys": toolKeysMigration,
 * ```
 *
 * It's frozen like any applied migration: never change it. A change to the
 * table's shape is a new, expand-only migration beside it (ADR 0012).
 */
export const toolKeysMigration: Migration = {
  // Migrations are frozen in time: they use `Kysely<any>`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async up(db: Kysely<any>): Promise<void> {
    await db.schema
      .createTable("tool_keys")
      // The call's key: the Shell sends its Proposal's id.
      .addColumn("key", "text", (col) => col.primaryKey())
      // Who it was done as, by their `sub`.
      .addColumn("user_sub", "text", (col) => col.notNull())
      // The Tool that did it, by its name within the App.
      .addColumn("tool", "text", (col) => col.notNull())
      // The id of the record it made.
      .addColumn("record_id", "text", (col) => col.notNull())
      // The write's transaction's time.
      .addColumn("at", "timestamptz", (col) =>
        col.notNull().defaultTo(sql`now()`),
      )
      .execute();
  },

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async down(db: Kysely<any>): Promise<void> {
    await db.schema.dropTable("tool_keys").execute();
  },
};

/**
 * An App's `tool_keys` table, as {@link toolKeysMigration} creates it: one
 * row per key a Tool has done something for, kept for good: the App's
 * database role may add to it and never change or delete a row (`@poc/db`'s
 * role step).
 */
export interface ToolKeysTable {
  key: string;
  userSub: string;
  tool: string;
  recordId: string;
  at: ColumnType<Date, Date | string | undefined, never>;
}

/**
 * An App's database, or a transaction on it, with a `tool_keys` table
 * whatever else it holds. Kysely can't infer a generic database type
 * through a `Transaction`, so it takes any and the table is typed inside.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type WithToolKeys = Kysely<any>;

const keys = (db: WithToolKeys) => db as Kysely<{ toolKeys: ToolKeysTable }>;

/** A key, with who used it and for which Tool, by its name within the App. */
export interface UsedKey {
  key: string;
  userSub: string;
  tool: string;
}

/**
 * Stores `key` as done, with the id of the record made: call it in the
 * same transaction as the write, so a rollback loses both and a commit
 * keeps both. A key that's already stored fails the insert, and so the
 * transaction: nothing is done twice for one key, whoever asks.
 */
export async function storeKey(
  trx: WithToolKeys,
  { key, userSub, tool, recordId }: UsedKey & { recordId: string },
): Promise<void> {
  await keys(trx)
    .insertInto("toolKeys")
    .values({ key, userSub, tool, recordId })
    .execute();
}

/**
 * The id of the record the call with `key` made, or nothing if that User
 * has done nothing with it through that Tool: what a Tool's `done` builds
 * its first outcome from.
 */
export async function recordIdOfKey(
  db: WithToolKeys,
  { key, userSub, tool }: UsedKey,
): Promise<string | undefined> {
  const row = await keys(db)
    .selectFrom("toolKeys")
    .select("recordId")
    .where("key", "=", key)
    .where("userSub", "=", userSub)
    .where("tool", "=", tool)
    .executeTakeFirst();
  return row?.recordId;
}
