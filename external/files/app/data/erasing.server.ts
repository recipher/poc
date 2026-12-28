// Erasing for good (ADR 0113), as an Administrator alone may: a Transfer,
// whichever side sent it and whatever its status, or the title of a closed
// File request. Written as `files_erasure`, the only role that may change a
// Change. It never reads what it clears back to whoever asked.
import type { Author, Result } from "@poc/db";
import { type Asker, platform } from "@poc/fga";
import type { ChangeFields } from "@poc/history";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { EraseRefusal } from "../lib/erasing.ts";
import type { Checks } from "./checks.server.ts";
import {
  askForFilesLeft,
  deleteEndedFilesNow,
} from "./deleting-files.server.ts";
import {
  eraseFileRequest,
  fileRequestRecord,
} from "./file-request-status.server.ts";
import type { StoredFiles } from "./stored-files.server.ts";
import { transferSummary } from "./files-events.server.ts";
import { transferRecord } from "./transfer-history.server.ts";
import { erase } from "./transfer-status.server.ts";

/** Who erases, and the database as each role that does it. */
export interface Eraser {
  db: Kysely<DB>;
  /** The database as `files_erasure`, connected to only to Erase. */
  erasureDb: () => Kysely<DB>;
  author: Author;
  asker: Asker;
}

const done = { ok: true, value: undefined } as const;
const refused = (failure: EraseRefusal) => ({ ok: false, failure }) as const;

/** Whether `asker`'s User is an Administrator now. */
const mayErase = (asker: Asker) =>
  asker.check(platform, "administrator", { mutation: true });

/**
 * Erases the Transfer `id` as `author`, for a reason our staff alone see:
 * its title, message, file names and their fingerprints go at once, from
 * History too, and then its files. Should deleting those fail it's still
 * Erased, and the check it asked for deletes them later.
 */
export async function eraseTransfer(
  {
    db,
    erasureDb,
    author,
    asker,
    stored,
    checks,
  }: Eraser & { stored: Pick<StoredFiles, "delete">; checks: Checks },
  id: string,
  reason: string,
): Promise<Result<undefined, EraseRefusal>> {
  if (!(await mayErase(asker))) return refused("notPermitted");
  const about = await transferSummary(db, id);
  if (!about) return refused("notPermitted");
  const failure = await erasureDb()
    .transaction()
    .execute(async (trx) => {
      const failure = await erase(trx, author, id, reason, about);
      if (failure) return failure;
      await clearHistory(trx, transferRecord, id);
      await askForFilesLeft(checks, id);
      return undefined;
    });
  if (failure) return refused(failure);
  await deleteEndedFilesNow(db, stored, id);
  return done;
}

/**
 * Erases the title of the File request `id`, which is Completed or
 * Cancelled, and every one it has had, from History too. Its status stays.
 */
export async function eraseFileRequestTitle(
  { erasureDb, author, asker }: Eraser,
  id: string,
  reason: string,
): Promise<Result<undefined, EraseRefusal>> {
  if (!(await mayErase(asker))) return refused("notPermitted");
  const failure = await erasureDb()
    .transaction()
    .execute(async (trx) => {
      const failure = await eraseFileRequest(trx, author, id, reason);
      if (!failure) await clearHistory(trx, fileRequestRecord, id);
      return failure;
    });
  return failure ? refused(failure) : done;
}

/** Clears the titles and file names in every Change to one record. */
async function clearHistory(
  trx: Transaction<DB>,
  recordKind: string,
  recordId: string,
): Promise<void> {
  const changes = await trx
    .selectFrom("history")
    .select(["id", "before", "after"])
    .where("recordKind", "=", recordKind)
    .where("recordId", "=", recordId)
    .execute();
  for (const { id, before, after } of changes) {
    await trx
      .updateTable("history")
      .set({
        before: before && JSON.stringify(cleared(before as ChangeFields)),
        after: JSON.stringify(cleared(after as ChangeFields)),
      })
      .where("id", "=", id)
      .execute();
  }
}

/** `fields` as a Change held them, with no title and no file's name. */
function cleared(fields: ChangeFields): ChangeFields {
  return {
    ...fields,
    ...("title" in fields && { title: null }),
    ...(Array.isArray(fields.files) && {
      files: fields.files.map((file: ChangeFields) => ({
        ...file,
        name: null,
      })),
    }),
  };
}
