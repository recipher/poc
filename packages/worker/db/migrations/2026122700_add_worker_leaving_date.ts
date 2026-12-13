// Migrations are frozen in time: they use `Kysely<any>` and no App code.
import type { Kysely } from "kysely";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): a nullable column the old server neither writes
  // nor reads, so every Worker, and each the old server adds, has none.
  //
  // The Worker's last day employed, inclusive, if one is known. No check
  // against `start_date`: the old server, or a rollback, can move the Start
  // date without knowing the Leaving date, and the App checks the pair as
  // it saves.
  await db.schema
    .alterTable("workers")
    .addColumn("leaving_date", "date")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("workers").dropColumn("leaving_date").execute();
}
