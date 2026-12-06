import { newId, SYSTEM } from "@poc/db";
import type { Kysely } from "kysely";

import {
  accountDetailTypes,
  accountSource,
  workerDetailTypes,
  workerSource,
  type Event,
} from "../index.ts";
import { addChange, type WrittenRecord } from "./history.ts";
import { addToOutbox } from "./outbox.ts";

/** The record a reseed writes: Account's accounts or Worker's workers. */
const records = {
  accounts: {
    source: accountSource,
    detailTypes: accountDetailTypes,
    key: "account",
  },
  workers: {
    source: workerSource,
    detailTypes: workerDetailTypes,
    key: "worker",
  },
} as const;

export interface ReseedOptions<Row extends { id: string }> {
  /** The owner's table: `accounts` or `workers`. */
  table: keyof typeof records;
  /** The seed's rows: its seeded fields, `id` included, and nothing else. */
  rows: readonly Row[];
  /** When the seed says a row it inserts was created and last updated. */
  seededAt: Date;
  /**
   * Whether the owner keeps a History (ADR 0017), so the reseed records its
   * Changes, by System, in it. Off by default, until every owner has a
   * `history` table.
   */
  keepsHistory?: boolean;
}

/**
 * An owner's reseed, a write by System in the seed's transaction `trx`.
 *
 * A seeded row that's missing is inserted at `version 1`, created and
 * updated at `seededAt` by System, and announces nothing. A seeded row
 * changes only when one of its seeded fields differs from the seed or it's
 * Archived: it's put back to the seed, un-Archived, its `version` bumped,
 * `updated_*` set to now and System, `created_*` restored, and an Event added
 * to the outbox, `restored` if it was only un-Archived, `changed` otherwise.
 * Any other row is left exactly as it is, so `version` never goes down.
 *
 * With `keepsHistory`, each write also adds its Change by System to the
 * owner's History: `added` for an inserted row, every field; `edited`
 * (`restored` if it was only un-Archived) for a row put back, only the
 * fields that changed. A row left alone records nothing.
 */
export async function reseed<Row extends { id: string }>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  trx: Kysely<any>,
  { table, rows, seededAt, keepsHistory = false }: ReseedOptions<Row>,
): Promise<void> {
  const { source, detailTypes, key } = records[table];
  const created = { createdAt: seededAt, createdBy: SYSTEM };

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

  const missing = rows.filter(({ id }) => !held.has(id));
  if (missing.length > 0) {
    const inserted: Record<string, unknown>[] = await trx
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
    if (keepsHistory) {
      for (const row of inserted) {
        await addChange(trx, {
          record: key,
          kind: "added",
          by: SYSTEM,
          before: null,
          after: row as WrittenRecord,
        });
      }
    }
  }

  for (const row of rows) {
    const current = held.get(row.id);
    if (!current) continue;
    const fieldsDiffer = Object.entries(row).some(
      ([field, value]) => current[field] !== value,
    );
    if (!fieldsDiffer && !current.archived) continue;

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

    if (keepsHistory) {
      await addChange(trx, {
        record: key,
        kind: fieldsDiffer ? "edited" : "restored",
        by: SYSTEM,
        before: current,
        after: written as WrittenRecord,
      });
    }
    await addToOutbox(trx, {
      source,
      detailType: detailTypes[fieldsDiffer ? "changed" : "restored"],
      detail: {
        id: newId(),
        by: SYSTEM,
        [key]: record(written),
      },
    } as Event);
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
