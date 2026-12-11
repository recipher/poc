import type { Author } from "@poc/db";
import { sql, type Kysely, type Transaction } from "kysely";

import { ulid } from "../lib/ulid.ts";

/**
 * What every update of one of Entities' records sets beside its fields:
 * now, by `author`, a version on.
 */
export function updatedBy(author: Author) {
  return {
    updatedAt: sql<Date>`now()`,
    updatedBy: author,
    version: sql<number>`version + 1`,
  };
}

/**
 * Whether `error` is a clash on the unique index `index`: such as
 * `legal_entities_registration_number_key`, on the Country and the
 * registration number, `pay_groups_name_key`, on the Legal Entity and a
 * Pay group's lowercased name, or `payroll_providers_name_key`, on the
 * Country and a Payroll provider's lowercased name.
 */
export function isUniqueClash(error: unknown, index: string) {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "23505" &&
    "constraint" in error &&
    error.constraint === index
  );
}

/**
 * Why a write can't give a record the choice `chosen` (a Payroll provider,
 * a Milestone set) in place of its `current` one (none for a record it
 * adds), or `undefined` if it may. Choosing none and keeping the current
 * one, Archived or not, are always allowed. A newly chosen one is `read`
 * as it is now, share-locking its row so it can't be Archived until the
 * write commits, and is `unavailable` if its id is malformed or unknown,
 * else whatever `refuse` says of it.
 */
export async function refuseNewChoice<Row, Refusal>(
  chosen: string | null,
  current: string | null,
  {
    read,
    unavailable,
    refuse,
  }: {
    read: (id: string) => Promise<Row | undefined>;
    unavailable: Refusal;
    refuse: (row: Row) => Refusal | undefined;
  },
): Promise<Refusal | undefined> {
  if (chosen === null || chosen === current) return undefined;
  if (!ulid.test(chosen)) return unavailable;
  const row = await read(chosen);
  return row ? refuse(row) : unavailable;
}

/**
 * Runs `write` in a transaction of `db`'s: `db` itself, should it be one,
 * such as the seed's (`runSeed`), since Kysely can't begin one inside
 * another, else a new one.
 */
export function inTransaction<Database, R>(
  db: Kysely<Database>,
  write: (trx: Transaction<Database>) => Promise<R>,
): Promise<R> {
  return db.isTransaction
    ? write(db as Transaction<Database>)
    : db.transaction().execute(write);
}
