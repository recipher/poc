// Filling the rows of Home's Copies from before they kept more than a status
// (`2026122500_expand_copies`), for `receive` and the seed.
import type { Insertable, Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Fills the row of the Copy `table` at `row`'s `id` and `version`, if it's
 * from before the Copy kept a name, and resolves to whether it did.
 * `applyToCopy` leaves such a row alone when its record is announced again
 * at the `version` it already holds, which is how it's to be filled (ADR
 * 0045). A row with a name is whole, so it's never touched.
 */
export async function fillCopy<Table extends "workerCopies" | "accountCopies">(
  db: Kysely<DB>,
  table: Table,
  row: Insertable<DB[Table]> & { id: string; version: number },
): Promise<boolean> {
  // Kysely can't follow a table picked by a type parameter, as in
  // `applyToCopy`.
  const { numUpdatedRows } = await db
    .updateTable(table as "workerCopies")
    .set(row as Insertable<DB["workerCopies"]>)
    .where("id", "=", row.id)
    .where("version", "=", row.version)
    .where("name", "is", null)
    .executeTakeFirst();
  return numUpdatedRows === 1n;
}
