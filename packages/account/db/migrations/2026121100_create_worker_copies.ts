import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): a new table the old server never reads.
  //
  // Account's read-only Copy of Worker's Workers, kept up to date by
  // Worker's Events: only what an Account's Workers tab shows, plus the
  // Account a Worker works for, `archived` and the `version` an Event
  // applies over. No foreign keys and no check constraints, since Worker
  // decides its values, and rows are never deleted.
  await db.schema
    .createTable("worker_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("role", "text", (col) => col.notNull())
    .addColumn("status", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("account_id", "text")
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  // An Account's Workers tab reads its Workers by `account_id`.
  await db.schema
    .createIndex("worker_copies_account_id_index")
    .on("worker_copies")
    .column("account_id")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("worker_copies").execute();
}
