import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): a new table the old server never reads, and a
  // nullable column it never writes.
  //
  // Worker's read-only Copy of Account's Accounts, kept up to date by
  // Account's Events: only what Worker reads, plus `archived` and the
  // `version` an Event applies over. No foreign keys and no check
  // constraints, since Account decides its values, and rows are never
  // deleted.
  await db.schema
    .createTable("account_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  // The Account a Worker works for, if any. No foreign key, since the Copy
  // can lag Account, and no index.
  await db.schema
    .alterTable("workers")
    .addColumn("account_id", "text")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("workers").dropColumn("account_id").execute();
  await db.schema.dropTable("account_copies").execute();
}
