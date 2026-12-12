// What Worker's tuple outbox drains to FGA (ADR 0034): each Worker's
// `platform`, `owner` and `account` tuples, and its Owners' membership of
// the Worker App, `app:worker#member`. It also clears the cached Worker
// lists the change touches (ADR 0035).
import { listCache, type TupleSource } from "@poc/fga/server";
import { sql, type Kysely } from "kysely";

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

  // A Worker's own lists, and those of the Owners and Account members, its
  // Workforce managers among them (ADR 0062), of its Account before and
  // after, as the Account Copy knows them, are the ones it changes.
  async clearLists(db, emails, states) {
    const accountIds = [
      ...new Set(states.flatMap(({ accountId }) => accountId ?? [])),
    ];
    const [owners, members] = await Promise.all([
      accountOwners(db, accountIds),
      accountMembers(db, accountIds),
    ]);
    await listCache(db).clear([...new Set([...emails, ...owners, ...members])]);
  },
};

/**
 * The Account members of the Accounts with `ids`, as the Account Copy knows
 * them, by email as a key.
 */
async function accountMembers(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .selectFrom("accountCopies")
    .select(sql<string>`unnest(member_emails)`.as("email"))
    .where("id", "in", ids)
    .execute();
  return rows.map((row) => row.email);
}

/**
 * The Owners of the Accounts with `ids`, as the Account Copy knows them,
 * lowercased and trimmed as FGA knows them. An Account the Copy lacks, or
 * knows no Owner of, has none.
 */
export async function accountOwners(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<string[]> {
  if (ids.length === 0) return [];
  const owner = sql<string>`lower(trim(owner_email))`;
  const rows = await db
    .selectFrom("accountCopies")
    .select(owner.as("email"))
    .distinct()
    .where("id", "in", ids)
    .where("ownerEmail", "is not", null)
    .execute();
  return rows.map((row) => row.email);
}
