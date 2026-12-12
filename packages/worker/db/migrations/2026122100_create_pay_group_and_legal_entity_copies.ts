import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): new tables the old server never reads.
  //
  // Worker's read-only Copies of Entities' Pay groups and Legal Entities,
  // kept up to date by Entities' Events (ADR 0044), for offering and
  // checking a Worker's Pay group (ADR 0061): only what Worker reads, plus
  // `archived` and the `version` an Event applies over. Internal Legal
  // Entities, which belong to no Account, are kept too, with no
  // `account_id`. No foreign keys, since either Copy can lag the other, no
  // check constraints, since Entities decides its values, and rows are
  // never deleted.
  await db.schema
    .createTable("pay_group_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("legal_entity_id", "text", (col) => col.notNull())
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  await db.schema
    .createTable("legal_entity_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("legal_name", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("account_id", "text")
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("legal_entity_copies").execute();
  await db.schema.dropTable("pay_group_copies").execute();
}
