// What Worker's tuple outbox drains to FGA (ADR 0034): each Worker's
// `platform`, `owner` and `account` tuples, and its Owners' membership of
// the Worker App, `app:worker#member`.
import type { TupleSource } from "@poc/fga/server";
import { sql } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * The part of a Worker its tuples are made from, as the trigger puts it in
 * the tuple outbox (`2026121400_create_tuple_outbox`).
 */
export interface WorkerOwnership {
  email: string;
  accountId: string | null;
}

/** The Worker App's tuple source, for its drains, sweep and migrator. */
export const workerTuples: TupleSource<DB, WorkerOwnership> = {
  type: "worker",

  async read(db, ids) {
    const rows = await db
      .selectFrom("workers")
      .select(["id", "email", "accountId"])
      .where("id", "in", ids)
      .execute();
    return new Map(rows.map(({ id, ...state }) => [id, state]));
  },

  owner: ({ email }) => email,

  related: (id, { accountId }) =>
    accountId
      ? [
          {
            user: `account:${accountId}`,
            relation: "account",
            object: `worker:${id}`,
          },
        ]
      : [],

  async owning(db, emails) {
    const owned = sql<string>`lower(trim(email))`;
    const rows = await db
      .selectFrom("workers")
      .select(owned.as("email"))
      .distinct()
      .where(owned, "in", emails)
      .execute();
    return rows.map((row) => row.email);
  },

  async ids(db) {
    const rows = await db
      .selectFrom("workers")
      .select("id")
      .orderBy("id")
      .execute();
    return rows.map((row) => row.id);
  },
};
