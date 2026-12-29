import type { Author, Result } from "@poc/db";
import type { EntitiesEvent, EventKind } from "@poc/events";
import {
  addToOutbox,
  writeThenDrain,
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

export function updatedBy(author: Author) {
  return {
    updatedAt: sql<Date>`now()`,
    updatedBy: author,
    version: sql<number>`version + 1`,
  };
}

export function isUniqueClash(error: unknown, index: string) {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "23505" &&
    "constraint" in error &&
    error.constraint === index
  );
}

export interface NameHolder {
  name: string;
  archived: boolean;
}

export interface NameTaken<Holder extends NameHolder = NameHolder> {
  ok: false;
  failure: "nameTaken";
  holder: Holder;
}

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

export function pickColumns<Row, Column extends keyof Row>(
  row: Row,
  columns: readonly Column[],
): Pick<Row, Column> {
  return Object.fromEntries(
    columns.map((column) => [column, row[column]]),
  ) as Pick<Row, Column>;
}

const archivable = {
  operationsTeams: "operations-team",
  payrollProviders: "payroll-provider",
} as const;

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

export type AnnounceRecord = (
  table: SupportingTable,
  kind: EventKind,
  id: string,
  before: ChangeFields | null,
) => Promise<void>;

/**
 * Runs `write` as `writeThenDrain` does, handing it `announce`, which adds
 * the Event of a write by `author` to an Operations team, Payroll
 * provider, Supplementary cycle or Off-cycle to the outbox (ADR 0044).
 * With no `publisher`, as the seed's writes have, `announce` adds nothing.
 *
 * With a `writer`, for a record that has tuples in FGA (ADR 0109), it first
 * drains the tuple outbox to it (`drainTuplesAfterWrite`, which never throws),
 * so whoever hears the Event finds FGA up to date.
 */
export async function announcingRecord<R>(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<EntitiesEvent> | undefined,
  write: (trx: Transaction<DB>, announce: AnnounceRecord) => Promise<R>,
  { writer }: { writer?: TupleWriter } = {},
): Promise<R> {
  return writeThenDrain(
    db,
    publisher,
    (trx) =>
      write(trx, async (table, kind, id, before) => {
        if (!publisher) return;
        const [record] = await supportingRecordsIn(trx, table, [id]);
        await addToOutbox(
          trx,
          supportingEventOf(table, kind, author, record!, before),
        );
      }),
    writer && {
      beforePublishing: () => drainTuplesAfterWrite(db, writer, entitiesTuples),
    },
  );
}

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
