import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): new tables the old server never reads, and two
  // seeded figures it shows only while they exist, so it shows two cards
  // until the new server arrives.
  //
  // Home's read-only Copies of Worker's Workers and Account's Accounts, kept
  // up to date by their Events: only what Home counts, plus `archived` and
  // the `version` an Event applies over. No foreign keys and no check
  // constraints, since the owning Apps decide their values, and rows are never
  // deleted.
  for (const table of ["worker_copies", "account_copies"]) {
    await db.schema
      .createTable(table)
      .addColumn("id", "text", (col) => col.primaryKey())
      .addColumn("status", "text", (col) => col.notNull())
      .addColumn("archived", "boolean", (col) => col.notNull())
      .addColumn("version", "integer", (col) => col.notNull())
      .execute();
  }

  // Active workers and Open accounts, which Home now counts from its Copies.
  await db.deleteFrom("stats").where("position", "in", [1, 2]).execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("account_copies").execute();
  await db.schema.dropTable("worker_copies").execute();
}
