import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Holidays keeps the Working weeks now, under new ids and versions from 1
  // (ADR 0122). What Entities announced drops to version 0, so Holidays'
  // outranks it whatever its version was, and it stands until then. The
  // server a deploy behind reads the same days: there's one a Country.
  await db.updateTable("working_week_copies").set({ version: 0 }).execute();
}

export async function down(): Promise<void> {
  // The versions Entities' had are gone, and it no longer announces any.
}
