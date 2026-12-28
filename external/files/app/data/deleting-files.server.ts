// Deleting the files of a Transfer that has ended: once the move that ended
// it has committed, and again by whatever asks later, until storage says
// they're gone (`files_deleted_at`).
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { TransferStatus } from "../lib/transfers.ts";
import type { Checks } from "./checks.server.ts";
import type { StoredFiles } from "./stored-files.server.ts";

/** The statuses whose files are deleted as soon as a Transfer has them. */
export const deletedAtOnce = [
  "refused",
  "recalled",
  "expired",
  "erased",
] as const satisfies TransferStatus[];

/**
 * Deletes the Transfer `id`'s files, if its status says to and they haven't
 * been. Throws when storage can't, for the caller to have it tried again.
 */
export async function deleteEndedFiles(
  db: Kysely<DB>,
  files: Pick<StoredFiles, "delete">,
  id: string,
  now = new Date(),
): Promise<void> {
  const held = await db
    .selectFrom("transfers")
    .innerJoin("transferFiles", "transferFiles.transferId", "transfers.id")
    .select("storageKey")
    .where("transfers.id", "=", id)
    .where("status", "in", deletedAtOnce)
    .where("filesDeletedAt", "is", null)
    .execute();
  if (held.length === 0) return;
  await files.delete(held.map(({ storageKey }) => storageKey));
  await db
    .updateTable("transfers")
    .set({ filesDeletedAt: now })
    .where("id", "=", id)
    .execute();
}

/**
 * How long after someone ends a Transfer its files are looked for again, in
 * milliseconds, in case deleting them failed: long enough for the move to
 * have committed.
 */
const deletingAgain = 60 * 1000;

/**
 * Asks for the files of the Transfer `id` to be looked for again, before the
 * move that ends it commits, so that a server that stops then still has them
 * deleted. Not being able to ask never stops the move: that no more is
 * disclosed matters most.
 */
export async function askForFilesLeft(
  checks: Checks,
  id: string,
): Promise<void> {
  try {
    await checks.schedule(id, deletingAgain);
  } catch (error) {
    console.error(
      `Couldn't ask for the files of ended Transfer ${id} to be checked for`,
      error,
    );
  }
}

/** `deleteEndedFiles`, leaving a failure to what `askForFilesLeft` asked for. */
export async function deleteEndedFilesNow(
  db: Kysely<DB>,
  files: Pick<StoredFiles, "delete">,
  id: string,
): Promise<void> {
  try {
    await deleteEndedFiles(db, files, id);
  } catch (error) {
    console.error(
      `Couldn't delete the files of ended Transfer ${id} yet`,
      error,
    );
  }
}
