// Ending what's had its time (ADR 0113), for good: `FilesHourlyJob`'s work,
// as `files_retention`. A run may be cut short anywhere, or run twice at
// once, so each part finds afresh what's due, does one record at a time, and
// deletes last whatever the next run would find it by.
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { ukDateOf } from "../lib/file-kinds.ts";
import { deletedAtOnce, deleteEndedFiles } from "./deleting-files.server.ts";
import { fileRequestRecord } from "./file-request-status.server.ts";
import type { StoredFiles } from "./stored-files.server.ts";
import { transferRecord } from "./transfer-history.server.ts";
import { expire } from "./transfer-status.server.ts";
import { ukDayStart } from "./uk-days.server.ts";

const hour = 60 * 60 * 1000;

/**
 * How long an upload that no Transfer names is kept, in milliseconds. It must
 * outlast the receipt that a Transfer is made with (`receiptLife`), by enough
 * that no Send is still under way.
 */
export const abandonedAfter = 24 * hour;

/** How long a record is kept, and a Download's address and browser. */
const recordYears = 6;
const addressYears = 1;

/**
 * The first of the UK's days that something kept for `years` is still kept
 * from at `now`: it goes at the end of the same date, `years` on. What
 * happened on 29 February goes at the end of 28 February in a year with none.
 */
export function keptFrom(now: Date, years: number): string {
  const [year, month, day] = ukDateOf(now).split("-").map(Number);
  // 29 February becomes 1 March in a year with none.
  return new Date(Date.UTC(year! - years, month! - 1, day))
    .toISOString()
    .slice(0, 10);
}

/**
 * Has `act` do each of `ids`, whichever others fail, and then throws if any
 * did: how many it did, by its own account.
 */
export async function each(
  ids: readonly { id: string }[],
  act: (id: string) => Promise<boolean>,
): Promise<number> {
  let done = 0;
  const failures: unknown[] = [];
  for (const { id } of ids) {
    try {
      if (await act(id)) done += 1;
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      `${failures.length} of ${ids.length} failed`,
    );
  }
  return done;
}

/** Makes each Available Transfer whose last day in UK time is over Expired. */
export async function expireTransfers(
  db: Kysely<DB>,
  now: Date,
): Promise<number> {
  const today = ukDateOf(now);
  const due = await db
    .selectFrom("transfers")
    .select("id")
    .where("status", "=", "available")
    .where("expiresOn", "<", today)
    .execute();
  return each(due, (id) =>
    db.transaction().execute((trx) => expire(trx, id, today)),
  );
}

/**
 * Deletes the files of each Transfer that has ended with them left: those
 * just made Expired, and any that a recall, a refusal or an earlier run
 * failed to delete.
 */
export async function deleteLeftFiles(
  db: Kysely<DB>,
  files: Pick<StoredFiles, "delete">,
  now: Date,
): Promise<number> {
  const left = await db
    .selectFrom("transfers")
    .select("id")
    .where("status", "in", deletedAtOnce)
    .where("filesDeletedAt", "is", null)
    .execute();
  return each(left, async (id) => {
    await deleteEndedFiles(db, files, id, now);
    return true;
  });
}

/** Deletes each upload that's over a day old and that no Transfer names. */
export async function deleteAbandonedUploads(
  db: Kysely<DB>,
  files: Pick<StoredFiles, "delete" | "uploadedBefore">,
  now: Date,
): Promise<number> {
  let deleted = 0;
  const before = new Date(now.getTime() - abandonedAfter);
  for await (const keys of files.uploadedBefore(before)) {
    if (keys.length === 0) continue;
    const named = await db
      .selectFrom("transferFiles")
      .select("storageKey")
      .where("storageKey", "in", keys)
      .execute();
    const kept = new Set(named.map(({ storageKey }) => storageKey));
    const abandoned = keys.filter((key) => !kept.has(key));
    if (abandoned.length === 0) continue;
    // Before the files, which are all that would lead another run to them.
    await db
      .deleteFrom("fileScans")
      .where("storageKey", "in", abandoned)
      .execute();
    await files.delete(abandoned);
    deleted += abandoned.length;
  }
  return deleted;
}

/** Clears the network address and browser of each Download over a year old. */
export async function clearAddresses(
  db: Kysely<DB>,
  now: Date,
): Promise<number> {
  const { numUpdatedRows } = await db
    .updateTable("downloads")
    .set({ networkAddress: null, browser: null })
    .where("at", "<", ukDayStart(keptFrom(now, addressYears)))
    .where((eb) =>
      eb.or([
        eb("networkAddress", "is not", null),
        eb("browser", "is not", null),
      ]),
    )
    .executeTakeFirst();
  return Number(numUpdatedRows);
}

/**
 * Deletes each Transfer sent over six years ago, with its History, its
 * Downloads and all else that's kept of it.
 */
export async function deleteTransferRecords(
  db: Kysely<DB>,
  files: Pick<StoredFiles, "delete">,
  now: Date,
): Promise<number> {
  const due = await db
    .selectFrom("transfers")
    .select("id")
    .where("sentAt", "<", ukDayStart(keptFrom(now, recordYears)))
    .execute();
  return each(due, async (id) => {
    await deleteFilesStillHeld(db, files, id);
    return db.transaction().execute(async (trx) => {
      const itsFiles = trx
        .selectFrom("transferFiles")
        .where("transferId", "=", id);
      await trx
        .deleteFrom("downloads")
        .where("fileId", "in", itsFiles.select("id"))
        .execute();
      await trx
        .deleteFrom("fileScans")
        .where("storageKey", "in", itsFiles.select("storageKey"))
        .execute();
      await trx
        .deleteFrom("transferFiles")
        .where("transferId", "=", id)
        .execute();
      for (const kept of [
        "transferOpeners",
        "transferReports",
        "transferCopyAnswers",
        "transferCopySettlements",
      ] as const) {
        await trx.deleteFrom(kept).where("transferId", "=", id).execute();
      }
      await trx
        .deleteFrom("history")
        .where("recordKind", "=", transferRecord)
        .where("recordId", "=", id)
        .execute();
      const { numDeletedRows } = await trx
        .deleteFrom("transfers")
        .where("id", "=", id)
        .executeTakeFirst();
      return numDeletedRows > 0n;
    });
  });
}

/**
 * Deletes the Transfer `id`'s files if they were never known to be deleted,
 * whatever its status: once its record goes, nothing else would find them.
 */
async function deleteFilesStillHeld(
  db: Kysely<DB>,
  files: Pick<StoredFiles, "delete">,
  id: string,
): Promise<void> {
  const held = await db
    .selectFrom("transferFiles")
    .innerJoin("transfers", "transfers.id", "transferFiles.transferId")
    .select("storageKey")
    .where("transferId", "=", id)
    .where("filesDeletedAt", "is", null)
    .execute();
  await files.delete(held.map(({ storageKey }) => storageKey));
}

/**
 * Deletes each File request Completed or Cancelled over six years ago, with
 * its History. Its answers were sent before that, so they've gone first; if
 * one failed to, it waits for the next run.
 */
export async function deleteFileRequestRecords(
  db: Kysely<DB>,
  now: Date,
): Promise<number> {
  const due = await db
    .selectFrom("fileRequests")
    .select("id")
    .where("closedAt", "<", ukDayStart(keptFrom(now, recordYears)))
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("transfers")
            .select("transfers.id")
            .whereRef("transfers.fileRequestId", "=", "fileRequests.id"),
        ),
      ),
    )
    .execute();
  return each(due, (id) =>
    db.transaction().execute(async (trx) => {
      await trx
        .deleteFrom("history")
        .where("recordKind", "=", fileRequestRecord)
        .where("recordId", "=", id)
        .execute();
      const { numDeletedRows } = await trx
        .deleteFrom("fileRequests")
        .where("id", "=", id)
        .executeTakeFirst();
      return numDeletedRows > 0n;
    }),
  );
}
