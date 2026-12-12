import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Time's read-only Copies of Entities' Legal Entities and Pay groups,
  // exactly Worker's, to name a Worker's Pay group: a Legal Entity's legal
  // name, Country and Account (none when Internal), a Pay group's name and
  // Legal Entity, plus `archived` and the `version` an Event applies over.
  // No foreign keys, since either Copy can lag the other, no check
  // constraints, since Entities decides its values, and rows are never
  // deleted.
  await db.schema
    .createTable("legal_entity_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("legal_name", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("account_id", "text")
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  await db.schema
    .createTable("pay_group_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("legal_entity_id", "text", (col) => col.notNull())
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("pay_group_copies").execute();
  await db.schema.dropTable("legal_entity_copies").execute();
}
