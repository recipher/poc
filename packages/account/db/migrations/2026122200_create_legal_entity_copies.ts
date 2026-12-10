import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): a new table the old server never reads.
  //
  // Account's read-only Copy of Entities' Legal Entities that belong to an
  // Account, kept up to date by Entities' Events (ADR 0044): only what an
  // Account's Legal Entities tab shows, plus the Account it belongs to,
  // `archived` and the `version` an Event applies over. Internal Legal
  // Entities, which belong to no Account, aren't kept. No foreign keys and
  // no check constraints, since Entities decides its values, and rows are
  // never deleted.
  await db.schema
    .createTable("legal_entity_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("account_id", "text", (col) => col.notNull())
    .addColumn("legal_name", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("registration_number", "text")
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  // An Account's Legal Entities tab reads its Legal Entities by
  // `account_id`.
  await db.schema
    .createIndex("legal_entity_copies_account_id_index")
    .on("legal_entity_copies")
    .column("account_id")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("legal_entity_copies").execute();
}
