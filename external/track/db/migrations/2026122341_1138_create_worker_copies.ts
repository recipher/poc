import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Track's read-only Copy of Worker's Workers (ADRs 0043, 0064), kept from
  // their Events: only whom each works for and where they're paid, which
  // let an Account's Owner and Payroll managers see the Pay runs of an
  // Internal Legal Entity's Pay group their EOR workers are in. As the
  // other Copies: no foreign keys, no check constraints, never deleted.
  // Expand only (ADR 0012): the old server never reads it.
  await db.schema
    .createTable("worker_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("account_id", "text")
    .addColumn("pay_group_id", "text")
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  await db.schema
    .createIndex("worker_copies_pay_group_id_index")
    .on("worker_copies")
    .column("pay_group_id")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("worker_copies").execute();
}
