import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Track's read-only Copies of Account's Accounts and Entities' Legal
  // Entities and Pay groups (ADR 0043), kept from their Events: what a Pay
  // run's list and page name it by, and whom it belongs to. A Legal
  // Entity's Account is null when Internal; its Operations team and
  // Payroll provider, and a Pay group's own Payroll provider and frequency,
  // are null when its Events don't carry them. `archived` and the
  // `version` an Event applies over. No foreign keys, since any Copy can
  // lag another and Pay runs can arrive before them all, no check
  // constraints, since the publishers decide their values, and rows are
  // never deleted.
  await db.schema
    .createTable("account_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  await db.schema
    .createTable("legal_entity_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("legal_name", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("account_id", "text")
    .addColumn("operations_team_id", "text")
    .addColumn("payroll_provider_id", "text")
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  await db.schema
    .createTable("pay_group_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("legal_entity_id", "text", (col) => col.notNull())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("payroll_provider_id", "text")
    .addColumn("frequency", "text")
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("pay_group_copies").execute();
  await db.schema.dropTable("legal_entity_copies").execute();
  await db.schema.dropTable("account_copies").execute();
}
