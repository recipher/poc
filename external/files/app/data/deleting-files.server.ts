// Deleting the files of a Transfer that has ended: once the move that ended
// it has committed, and again by whatever asks later, until storage says
// they're gone (`files_deleted_at`).
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { TransferStatus } from "../lib/transfers.ts";
import type { StoredFiles } from "./stored-files.server.ts";

/** The statuses whose files are deleted as soon as a Transfer has them. */
export const deletedAtOnce = [
  "refused",
  "recalled",
  "expired",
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
