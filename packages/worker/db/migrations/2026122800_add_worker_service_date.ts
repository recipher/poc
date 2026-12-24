// Migrations are frozen in time: they use `Kysely<any>` and no App code.
import type { Kysely } from "kysely";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): a nullable column the old server neither writes
  // nor reads, so every Worker, and each the old server adds, has none.
  //
  // The day the Worker's Length of service counts from, if that's before
  // their Start date. No check against `start_date`: the old server, or a
  // rollback, can move the Start date without knowing the Service date, and
  // the App checks the pair as it saves.
  await db.schema
    .alterTable("workers")
    .addColumn("service_date", "date")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("workers").dropColumn("service_date").execute();
}
