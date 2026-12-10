import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Entities' read-only Copy of Account's Accounts, kept up to date by
  // Account's Events (ADR 0043): only what the Belongs-to filter and picker
  // and a Legal Entity's page show, `archived` and the `version` an Event
  // applies over. No check constraints, since Account decides its values,
  // and rows are never deleted.
  await db.schema
    .createTable("account_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("account_copies").execute();
}
