// Migrations are frozen in time: they use `Kysely<any>` and no App code.
import type { Kysely } from "kysely";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): a nullable column the old server neither writes
  // nor reads, so every Worker, and each the old server adds, has none.
  //
  // The Pay group the Worker is paid in (ADR 0061). No foreign key to the
  // Copy: a Copy may lag, and keeps every Pay group it has heard of.
  await db.schema
    .alterTable("workers")
    .addColumn("pay_group_id", "text")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("workers").dropColumn("pay_group_id").execute();
}
