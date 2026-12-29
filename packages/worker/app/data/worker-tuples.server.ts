// What Worker's tuple outbox drains to FGA (ADR 0034): each Worker's
// `platform`, `owner` and `account` tuples, its links to its Country and
// Region, by which HR teams cover it (ADR 0123), and its Owners' membership
// of the Worker App, `app:worker#member`. It also clears the cached Worker
// lists the change touches (ADR 0035).
import { type Place, recordCoverage } from "@poc/fga";
import { listCache, type TupleSource } from "@poc/fga/server";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * The part of a Worker its tuples are made from, as the trigger puts it in
 * the tuple outbox (`2026122900_enqueue_worker_coverage`). A row from before
 * that migration names no Country or Region.
 */
export interface WorkerOwnership extends Place {
  email: string;
  accountId: string | null;
}

/** The Worker App's tuple source, for its drains, sweep and migrator. */
export const workerTuples: TupleSource<DB, WorkerOwnership> = {
  type: "worker",

  async read(db, ids) {
    const rows = await db
      .selectFrom("workers")
      .select(["id", "email", "accountId", "country", "region"])
      .where("id", "in", ids)
      .execute();
    return new Map(rows.map(({ id, ...state }) => [id, state]));
  },

  owner: ({ email }) => email,

  related: (id, { accountId, country, region }) => [
    ...(accountId
      ? [
          {
            user: `account:${accountId}`,
            relation: "account",
            object: `worker:${id}`,
          },
        ]
      : []),
    ...recordCoverage(`worker:${id}`, { country, region }),
  ],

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
  // after, as the Account Copy knows them, are the ones it changes. Those of
  // the HR team members who cover it wait for the cache to expire: only
  // Entities knows who they are (ADR 0123).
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
