import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Removes the Notes about the Worker `workerId`, or every Note, as nothing
 * else may: the `notes` table refuses it, so its owner, `db`, sets that
 * aside for the one transaction. For a test to remove a Worker, whose Notes
 * need it.
 */
export async function removeNotes(db: Kysely<DB>, workerId?: string) {
  await db.transaction().execute(async (trx) => {
    await sql`alter table notes disable trigger notes_add_only`.execute(trx);
    const notes = trx.deleteFrom("notes");
    await (
      workerId === undefined ? notes : notes.where("workerId", "=", workerId)
    ).execute();
    await sql`alter table notes enable trigger notes_add_only`.execute(trx);
  });
}
