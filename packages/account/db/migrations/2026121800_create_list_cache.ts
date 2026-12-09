import { createListCacheTable, dropListCacheTable } from "@poc/fga/server";
import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Each User's ListObjects answer for the Account list (ADR 0035). Expand
  // only (ADR 0012): the old server never reads it.
  await createListCacheTable(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await dropListCacheTable(db);
}
