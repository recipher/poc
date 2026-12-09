// An App's list cache (ADR 0035): its Users' ListObjects answers, in its own
// database, one row per User, relation and type. A copy of FGA's answer,
// never a rule.

import { sql, type Kysely } from "kysely";

import type { ListCache } from "../lists.ts";

/** The table's name, as `createListCacheTable` makes it. */
export const listCacheTable = "list_cache";

/** An App's `list_cache` table, as `createListCacheTable` makes it. */
export interface ListCacheTable {
  email: string;
  relation: string;
  type: string;
  ids: string[];
  fetchedAt: Date;
}

interface ListCacheDatabase {
  listCache: ListCacheTable;
}

/**
 * Creates the list cache's table, for an App's migration. The App's role
 * needs no `DELETE` on it: clearing an answer sets its `fetched_at` to the
 * epoch.
 */
// Migrations use `Kysely<any>`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function createListCacheTable(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable(listCacheTable)
    // Lowercased, as FGA knows the User.
    .addColumn("email", "text", (col) => col.notNull())
    .addColumn("relation", "text", (col) => col.notNull())
    .addColumn("type", "text", (col) => col.notNull())
    .addColumn("ids", sql`text[]`, (col) => col.notNull())
    .addColumn("fetched_at", "timestamptz", (col) => col.notNull())
    .addPrimaryKeyConstraint("list_cache_pkey", ["email", "relation", "type"])
    .execute();
}

/** Drops the list cache's table, for the migration's `down`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function dropListCacheTable(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable(listCacheTable).execute();
}

/**
 * The list cache in an App's database, which `db` (the App's, or a
 * transaction's, such as a drain's) has a `list_cache` table in.
 */
export function listCache<DB>(db: Kysely<DB>): ListCache {
  const cache = db as unknown as Kysely<ListCacheDatabase>;
  return {
    async get({ email, relation, type }) {
      return cache
        .selectFrom("listCache")
        .select(["ids", "fetchedAt"])
        .where("email", "=", email)
        .where("relation", "=", relation)
        .where("type", "=", type)
        .executeTakeFirst();
    },

    async put({ email, relation, type }, { ids, fetchedAt }) {
      await cache
        .insertInto("listCache")
        .values({ email, relation, type, ids, fetchedAt })
        .onConflict((oc) =>
          oc.columns(["email", "relation", "type"]).doUpdateSet((eb) => ({
            ids: eb.ref("excluded.ids"),
            fetchedAt: eb.ref("excluded.fetchedAt"),
          })),
        )
        .execute();
    },

    async clear(emails) {
      if (emails.length === 0) return;
      await cache
        .updateTable("listCache")
        .set({ fetchedAt: new Date(0) })
        .where("email", "in", [...emails])
        .execute();
    },
  };
}
