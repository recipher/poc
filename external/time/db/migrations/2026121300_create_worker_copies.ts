import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Time's read-only Copy of Worker's Workers, kept up to date by Worker's
  // Events: the whole Worker record but its audit columns, so a field Time
  // reads later needs no Worker announced again, `archived` and the
  // `version` an Event applies over. No foreign keys or check constraints,
  // since Worker decides its values (an Account or Pay group may be one Time
  // doesn't hold yet), and rows are never deleted.
  await db.schema
    .createTable("worker_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("role", "text", (col) => col.notNull())
    .addColumn("location", "text", (col) => col.notNull())
    .addColumn("status", "text", (col) => col.notNull())
    .addColumn("email", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("region", "text")
    .addColumn("start_date", "date", (col) => col.notNull())
    .addColumn("account_id", "text")
    .addColumn("pay_group_id", "text")
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("worker_copies").execute();
}
