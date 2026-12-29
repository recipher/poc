import { newId, SYSTEM } from "@poc/db";
import { addChange, type RecordKind, type WrittenRecord } from "@poc/history";
import type { Kysely } from "kysely";

import {
  accountDetailTypes,
  accountSource,
  entitiesSource,
  legalEntityDetailTypes,
  workerDetailTypes,
  workerSource,
  type BusEvent,
} from "../index.ts";
import { addToOutbox } from "./outbox.ts";

type Columns = Record<string, unknown>;

const records: Record<
  "accounts" | "workers" | "legalEntities",
  {
    source: string;
    detailTypes: Record<string, string>;
    record: RecordKind;
    key: string;
    added?: (row: Columns) => Columns;
  }
> = {
  accounts: {
    source: accountSource,
    detailTypes: accountDetailTypes,
    record: "account",
    key: "account",
  },
  workers: {
    source: workerSource,
    detailTypes: workerDetailTypes,
    record: "worker",
    key: "worker",
  },
  legalEntities: {
    source: entitiesSource,
    detailTypes: legalEntityDetailTypes,
    record: "legal-entity",
    key: "legalEntity",
    // Whom it belongs to, as Entities' Add records it: the Account's id,
    // or `internal`.
    added: ({ accountId, ...row }) => ({
      ...row,
      belongsTo: accountId ?? "internal",
    }),
  },
};

export interface ReseedOptions<Row extends { id: string }> {
  table: keyof typeof records;
  rows: readonly Row[];
  seededAt: Date;
  /**
   * Seeded columns the table's Events never carry, as the App's own writes
   * leave them out: kept out of an Event's record and `before`, though its
   * Change records them. None by default.
   */
  unannounced?: readonly (keyof Row & string)[];
  /**
   * What a row's Events carry that isn't a column of `table`, as the App's
   * own writes add it (a Legal Entity's Closures and Worked Holidays, say):
   * given the seed's transaction and the ids of the rows held, it resolves
   * to the fields to add to each one's Event record. Never in its `before`
   * or its Change. Nothing by default.
   */
  carried?: (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    trx: Kysely<any>,
    ids: readonly string[],
  ) => Promise<(id: string) => Record<string, unknown>>;
}

/**
 * Reseeds an owning App's table as System (ADR 0018). Missing rows are inserted
 * at version 1 and announce nothing; differing or archived rows bump version
 * (never decreasing) and announce `changed`/`restored`. Unannounced columns are
 * still restored and recorded in History, but omitted from Events.
 */
export async function reseed<Row extends { id: string }>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  trx: Kysely<any>,
  { table, rows, seededAt, unannounced = [], carried }: ReseedOptions<Row>,
): Promise<void> {
  const {
    source,
    detailTypes,
    record: kind,
    key,
    added = (row) => row,
  } = records[table];
  const created = { createdAt: seededAt, createdBy: SYSTEM };
  const isUnannounced = (field: string) =>
    (unannounced as readonly string[]).includes(field);
  const announced = <F extends Record<string, unknown>>(fields: F): F =>
    Object.fromEntries(
      Object.entries(fields).filter(([field]) => !isUnannounced(field)),
    ) as F;

  const held = new Map<string, Record<string, unknown>>(
    (
      await trx
        .selectFrom(table)
        .selectAll()
        .where(
          "id",
          "in",
          rows.map(({ id }) => id),
        )
        .forUpdate()
        .execute()
    ).map((row) => [row.id, row]),
  );

  let carriedOf: ((id: string) => Record<string, unknown>) | undefined;
  const carriedFor = async (id: string) => {
    if (!carried) return {};
    carriedOf ??= await carried(trx, [...held.keys()]);
    return carriedOf(id);
  };

  const missing = rows.filter(({ id }) => !held.has(id));
  if (missing.length > 0) {
    const inserted: Columns[] = await trx
      .insertInto(table)
      .values(
        missing.map((row) => ({
          ...row,
          ...created,
          updatedAt: seededAt,
          updatedBy: SYSTEM,
        })),
      )
      .returningAll()
      .execute();
    for (const row of inserted) {
      await addChange(trx, {
        record: kind,
        kind: "added",
        by: SYSTEM,
        before: null,
        after: added(row) as WrittenRecord,
      });
    }
  }

  for (const row of rows) {
    const current = held.get(row.id);
    if (!current) continue;
    const differing = Object.entries(row)
      .filter(([field, value]) => current[field] !== value)
      .map(([field]) => field);
    const fieldsDiffer = differing.length > 0;
    if (!fieldsDiffer && !current.archived) continue;
    const announces =
      current.archived || differing.some((field) => !isUnannounced(field));

    const written: Record<string, unknown> = await trx
      .updateTable(table)
      .set({
        ...row,
        archived: false,
        version: (current.version as number) + 1,
        ...created,
        updatedAt: new Date(),
        updatedBy: SYSTEM,
      })
      .where("id", "=", row.id)
      .returningAll()
      .executeTakeFirstOrThrow();

    const before = await addChange(trx, {
      record: kind,
      kind: fieldsDiffer ? "edited" : "restored",
      by: SYSTEM,
      before: current,
      after: written as WrittenRecord,
    });
    if (!announces) continue;
    const announcedBefore = before && announced(before);
    await addToOutbox(trx, {
      source,
      detailType: detailTypes[fieldsDiffer ? "changed" : "restored"],
      detail: {
        id: newId(),
        by: SYSTEM,
        [key]: {
          ...record(announced(written)),
          ...(await carriedFor(row.id)),
        },
        ...(announcedBefore && { before: announcedBefore }),
      },
    } as BusEvent);
  }
}

function record(written: Record<string, unknown>) {
  const { updatedAt, ...rest } = written;
  return {
    ...Object.fromEntries(
      Object.entries(rest).filter(([column]) => !column.startsWith("created")),
    ),
    updatedAt: (updatedAt as Date).toISOString(),
  };
}
