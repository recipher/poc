import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Track's read-only Copies of Entities' Supplementary cycles and
  // Off-cycles (ADR 0043), kept from their Events: whether a Pay run's
  // cycle is Archived, which Cancels an Off-cycle's Pay run and badges a
  // Supplementary cycle's. `archived` and the `version` an Event applies
  // over. No foreign keys, since a Schedule can arrive before its cycle,
  // and rows are never deleted. Expand only (ADR 0012): the old server
  // never reads them.
  await db.schema
    .createTable("supplementary_cycle_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("pay_group_id", "text", (col) => col.notNull())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("frequency", "text", (col) => col.notNull())
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  await db.schema
    .createTable("off_cycle_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("pay_group_id", "text", (col) => col.notNull())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("off_cycle_copies").execute();
  await db.schema.dropTable("supplementary_cycle_copies").execute();
}
