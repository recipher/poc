import type { Author, Result } from "@poc/db";
import type { EntitiesEvent, EventKind } from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import { drainTuplesAfterWrite, type TupleWriter } from "@poc/fga/server";
import { addChange, type ChangeFields } from "@poc/history";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { ulid } from "../lib/ulid.ts";
import { entitiesTuples } from "./entities-tuples.server.ts";
import {
  supportingEventOf,
  supportingRecordsIn,
  type SupportingTable,
} from "./record-events.server.ts";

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

/** The record, Archived or not, already holding a name no other may hold. */
export interface NameHolder {
  name: string;
  archived: boolean;
}

/** A refusal because `holder` already has the name. */
export interface NameTaken<Holder extends NameHolder = NameHolder> {
  ok: false;
  failure: "nameTaken";
  holder: Holder;
}

/**
 * Runs `write`, refusing it as `nameTaken` if it clashes on the unique
 * index `index`, naming the holder `holderOf` reads.
 */
export async function refusingTakenName<T, Holder extends NameHolder>(
  index: string,
  write: () => Promise<T>,
  holderOf: () => Promise<Holder>,
): Promise<T | NameTaken<Holder>> {
  try {
    return await write();
  } catch (error) {
    if (!isUniqueClash(error, index)) throw error;
    return { ok: false, failure: "nameTaken", holder: await holderOf() };
  }
}

/**
 * `row`'s `columns` and nothing else it holds, such as its version: a
 * record as the pages show it.
 */
export function pickColumns<Row, Column extends keyof Row>(
  row: Row,
  columns: readonly Column[],
): Pick<Row, Column> {
  return Object.fromEntries(
    columns.map((column) => [column, row[column]]),
  ) as Pick<Row, Column>;
}

/** The tables `setArchived` Archives in, and their records' kind. */
const archivable = {
  operationsTeams: "operations-team",
  payrollProviders: "payroll-provider",
} as const;

/**
 * Archives or restores, as `archived` says, the record of `table` with
 * `id`, by `author`, with its Archived or Restored Change, and gives it as
 * `read` reads it, all in one transaction of `db`'s. Its row is locked
 * first, so a write that newly chooses it, share-locking it, waits, and
 * whichever comes second sees the first. One that already is writes
 * nothing; otherwise `refuse`, if given, may refuse it. A malformed or
 * unknown `id` is `notFound`. A write announces it, `archived` or
 * `restored`, to `publisher` through the outbox, and writes its tuples to
 * `writer`, as `announcingRecord` says.
 */
export async function setArchived<Row, Refusal = never>(
  db: Kysely<DB>,
  author: Author,
  table: keyof typeof archivable,
  id: string,
  {
    archived,
    read,
    refuse,
    publisher,
    writer,
  }: {
    archived: boolean;
    read: (trx: Kysely<DB>) => Promise<Row>;
    refuse?: (trx: Kysely<DB>) => Promise<Refusal | undefined>;
    publisher: Publisher<EntitiesEvent> | undefined;
    writer?: TupleWriter;
  },
): Promise<Result<Row, "notFound"> | Refusal> {
  if (!ulid.test(id)) return { ok: false, failure: "notFound" };
  const write = async (
    trx: Transaction<DB>,
    announce: AnnounceRecord,
  ): Promise<Result<Row, "notFound"> | Refusal> => {
    const current = await trx
      .selectFrom(table)
      .select(["version", "archived"])
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst();
    if (!current) return { ok: false, failure: "notFound" };
    if (current.archived !== archived) {
      const refusal = await refuse?.(trx);
      if (refusal !== undefined) return refusal;
      const row = await trx
        .updateTable(table)
        .set({ archived, ...updatedBy(author) })
        .where("id", "=", id)
        .returning("version")
        .executeTakeFirstOrThrow();
      const before = await addChange(trx, {
        record: archivable[table],
        kind: archived ? "archived" : "restored",
        by: author,
        before: { id, version: current.version, archived: !archived },
        after: { id, version: row.version, archived },
      });
      await announce(table, archived ? "archived" : "restored", id, before);
    }
    return { ok: true, value: await read(trx) };
  };
  return announcingRecord(db, author, publisher, write, { writer });
}

/**
 * Adds to the outbox, in a write's transaction, the Event of a `kind`
 * write to the record `id` of `table`, as the write left it, with its
 * Change's `before`.
 */
export type AnnounceRecord = (
  table: SupportingTable,
  kind: EventKind,
  id: string,
  before: ChangeFields | null,
) => Promise<void>;

/**
 * Runs `write` in a transaction of `db`'s (`inTransaction`), handing it
 * `announce`, which adds the Event of a write by `author` to an Operations
 * team, Payroll provider, Supplementary cycle or Off-cycle to the outbox
 * in it (ADR 0044). Once it commits, it drains the outbox to `publisher`
 * if it announced anything (`drainAfterWrite`, which never throws): a
 * write that's refused or changes nothing announces nothing. With no
 * `publisher`, as the seed's writes have, `announce` adds nothing.
 *
 * With a `writer`, for a record that has tuples in FGA (ADR 0109), it first
 * drains the tuple outbox to it (`drainTuplesAfterWrite`, which never throws
 * either), so whoever hears the Event finds FGA up to date.
 */
export async function announcingRecord<R>(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<EntitiesEvent> | undefined,
  write: (trx: Transaction<DB>, announce: AnnounceRecord) => Promise<R>,
  { writer }: { writer?: TupleWriter } = {},
): Promise<R> {
  let announced = false;
  const result = await inTransaction(db, (trx) =>
    write(trx, async (table, kind, id, before) => {
      if (!publisher) return;
      const [record] = await supportingRecordsIn(trx, table, [id]);
      await addToOutbox(
        trx,
        supportingEventOf(table, kind, author, record!, before),
      );
      announced = true;
    }),
  );
  if (announced) {
    if (writer) await drainTuplesAfterWrite(db, writer, entitiesTuples);
    await drainAfterWrite(db, publisher!);
  }
  return result;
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
