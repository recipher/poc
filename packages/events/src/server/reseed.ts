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

/** A row as the table holds it, every column. */
type Columns = Record<string, unknown>;

/**
 * The record a reseed writes: Account's accounts, Worker's workers or
 * Entities' Legal Entities. `record` is its kind in the History, `key`
 * where its Events' `detail` carries it, and `added` the fields its Added
 * Change holds, as the App's own Add records them: the row as it is, if
 * it doesn't say.
 */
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
  /** The owning App's table: `accounts`, `workers` or `legalEntities`. */
  table: keyof typeof records;
  /** The seed's rows: its seeded fields, `id` included, and nothing else. */
  rows: readonly Row[];
  /** When the seed says a row it inserts was created and last updated. */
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
 * An owning App's reseed, a write by System in the seed's transaction `trx`.
 *
 * A seeded row that's missing is inserted at `version 1`, created and
 * updated at `seededAt` by System, and announces nothing. A seeded row
 * changes only when one of its seeded fields differs from the seed or it's
 * Archived: it's put back to the seed, un-Archived, its `version` bumped,
 * `updated_*` set to now and System, `created_*` restored, and an Event added
 * to the outbox, `restored` if it was only un-Archived, `changed` otherwise,
 * carrying the `before` of the Change it records.
 * Any other row is left exactly as it is, so `version` never goes down.
 *
 * Each write also adds its Change by System to the owner's History
 * (ADR 0018): `added` for an inserted row, every field, as the App's Add
 * records them (a Legal Entity's `accountId` as `belongsTo`: the Account's
 * id, or `internal`); `edited`
 * (`restored` if it was only un-Archived) for a row put back, only the
 * fields that changed. A row left alone records nothing.
 *
 * An `unannounced` column is put back and recorded like any other, but no
 * Event carries it, and a row put back only for one announces nothing.
 * What `carried` gives a row is added to its Event's record, read once in
 * `trx` when the first Event is added, so an Event carries all it would
 * from the App's own write.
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
  /** `fields` without the unannounced ones. */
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
  /** What `carried` gives the row with `id`, read on first asking. */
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

/** A record as its Events carry it: every column but `created_*`. */
function record(written: Record<string, unknown>) {
  const { updatedAt, ...rest } = written;
  return {
    ...Object.fromEntries(
      Object.entries(rest).filter(([column]) => !column.startsWith("created")),
    ),
    updatedAt: (updatedAt as Date).toISOString(),
  };
}
