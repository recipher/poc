// An App's list cache (ADR 0035): its Users' ListObjects answers, in its own
// database, one row per User, relation and type. A copy of FGA's answer,
// never a rule.

import type { Kysely } from "kysely";

import type { ListCache } from "../lists.ts";

/**
 * An App's `list_cache` table, which each App's migration creates with its
 * own copy of the DDL, as migrations use no package code that may change
 * (ADR 0012): email (lowercased), relation and type, its
 * primary key, then `ids text[]` and `fetched_at timestamptz`. The App's
 * role needs no `DELETE` on it: clearing an answer sets its `fetched_at` to
 * the epoch.
 */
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
