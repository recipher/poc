// Entities' Copy of Workers (ADR 0064): who each Legal Entity pays, for its
// Workers tab. Only for showing Workers: Entities never refuses a change,
// or decides who is Misassigned, by it (ADR 0061).
import type { WorkerRecord } from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

export async function applyWorker(
  db: Kysely<DB>,
  { id, name, accountId, payGroupId, archived, version }: WorkerRecord,
): Promise<void> {
  await applyToCopy(db, "workerCopies", {
    id,
    name,
    accountId,
    payGroupId: payGroupId ?? null,
    archived,
    version,
  });
}
