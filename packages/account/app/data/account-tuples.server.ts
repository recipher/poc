// What Account's tuple outbox drains to FGA (ADR 0034): each Account's
// `platform` and `owner` tuples, and its Owners' membership of the Account
// App, `app:account#member`. It also clears its Owners' cached Account
// lists (ADR 0035).
import { listCache, type TupleSource } from "@poc/fga/server";
import { sql } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * The part of an Account its tuples are made from, as the trigger puts it
 * in the tuple outbox (`2026121600_create_tuple_outbox`): its Owner's email.
 */
export interface AccountOwnership {
  email: string;
}

/** The Account App's tuple source, for its drains, sweep and migrator. */
export const accountTuples: TupleSource<DB, AccountOwnership> = {
  type: "account",

  async read(db, ids) {
    const rows = await db
      .selectFrom("accounts")
      .select(["id", "ownerEmail"])
      .where("id", "in", ids)
      .execute();
    return new Map(
      rows.map(({ id, ownerEmail }) => [id, { email: ownerEmail }]),
    );
  },

  owner: ({ email }) => email,

  async owning(db, emails) {
    const owned = sql<string>`lower(trim(owner_email))`;
    const rows = await db
      .selectFrom("accounts")
      .select(owned.as("email"))
      .distinct()
      .where(owned, "in", emails)
      .execute();
    return rows.map((row) => row.email);
  },

  async ids(db) {
    const rows = await db
      .selectFrom("accounts")
      .select("id")
      .orderBy("id")
      .execute();
    return rows.map((row) => row.id);
  },

  // An Account's Owners before and after are the only Users whose Account
  // lists it changes.
  clearLists: (db, emails) => listCache(db).clear(emails),
};
