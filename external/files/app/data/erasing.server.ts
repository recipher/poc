// Erasing for good (ADR 0113), as an Administrator alone may: a Transfer,
// whichever side sent it and whatever its status, or the title of a closed
// File request. Written as `files_erasure`, the only role that may change a
// Change. It never reads what it clears back to whoever asked.
import type { Result } from "@poc/db";
import type { ChangeFields } from "@poc/history";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { EraseRefusal } from "../lib/erasing.ts";
import { isAdministrator } from "./administrator.server.ts";
import type { Checks } from "./checks.server.ts";
import {
  askForFilesLeft,
  deleteEndedFilesNow,
} from "./deleting-files.server.ts";
import {
  eraseFileRequest,
  fileRequestRecord,
} from "./file-request-status.server.ts";
import type { Sender } from "./recipient.server.ts";
import type { StoredFiles } from "./stored-files.server.ts";
import { transferSummary } from "./files-events.server.ts";
import { asTeamsMove } from "./team-now.server.ts";
import { transferRecord } from "./transfer-history.server.ts";
import { erase } from "./transfer-status.server.ts";

/** Who erases, and the database as each role that does it. */
export interface Eraser extends Pick<Sender, "db" | "author" | "asker"> {
  /** The database as `files_erasure`, connected to only to Erase. */
  erasureDb: () => Kysely<DB>;
}

const done = { ok: true, value: undefined } as const;
const refused = (failure: EraseRefusal) => ({ ok: false, failure }) as const;

/** Who erases a Transfer, and what deleting its files needs. */
type TransferEraser = Eraser & {
  stored: Pick<StoredFiles, "delete">;
  checks: Checks;
};

/**
 * Erases the Transfer `id` as `author`, for a reason our staff alone see:
 * its title, message, file names and their fingerprints go at once, from
 * History too, and then its files. Should deleting those fail it's still
 * Erased, and the check it asked for deletes them later.
 */
export const eraseTransfer = (
  by: TransferEraser,
  id: string,
  reason: string,
): Promise<Result<undefined, EraseRefusal>> =>
  asTeamsMove(() => eraseNow(by, id, reason));

async function eraseNow(
  { db, erasureDb, author, asker, stored, checks }: TransferEraser,
  id: string,
  reason: string,
): Promise<Result<undefined, EraseRefusal>> {
  if (!(await isAdministrator(asker, { mutation: true }))) {
    return refused("notPermitted");
  }
  // Before its row is locked: this connection could be one that waits for it.
  const read = await db
    .selectFrom("transfers")
    .select("version")
    .where("id", "=", id)
    .executeTakeFirst();
  if (!read) return refused("notPermitted");
  const about = (await transferSummary(db, id))!;
  const failure = await erasureDb()
    .transaction()
    .execute(async (trx) => {
      const failure = await erase(trx, author, id, reason, { ...read, about });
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
  if (!(await isAdministrator(asker, { mutation: true }))) {
    return refused("notPermitted");
  }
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
