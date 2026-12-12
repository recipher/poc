import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Entities' read-only Copy of Worker's Workers, kept up to date by
  // Worker's Events (ADR 0064): only what the Workers tab shows, their
  // name, Account and Pay group, null when none, `archived` and the
  // `version` an Event applies over. It's only for showing Workers: never
  // for refusing a change or deciding who is Misassigned (ADR 0061). No
  // foreign keys or check constraints, since Worker decides its values (a
  // Pay group may be one Entities has never held), and rows are never
  // deleted. Expand only (ADR 0012): a server a deploy behind never reads it.
  await db.schema
    .createTable("worker_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("account_id", "text")
    .addColumn("pay_group_id", "text")
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  // The Workers tab reads a Legal Entity's Workers by their Pay groups.
  await db.schema
    .createIndex("worker_copies_pay_group_id_idx")
    .on("worker_copies")
    .column("pay_group_id")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("worker_copies").execute();
}
