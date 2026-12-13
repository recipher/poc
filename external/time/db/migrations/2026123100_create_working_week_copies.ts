import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Time's read-only Copy of Entities' Working weeks (ADR 0053), kept by
  // its `Working week …` Events by `version`: a Country's working days as
  // ISO weekdays, 1 (Monday) to 7 (Sunday), and whether it's removed.
  // Counting reads a Country's `days` whether or not it's removed, and a
  // Country with none is Monday to Friday. No unique Country: the local
  // seed's rows, at version 0, may sit beside a real one under Entities'
  // id, which wins by its higher version. No check constraints, since
  // Entities decides the values, and rows are never deleted. Expand only
  // (ADR 0012): a server a deploy behind never reads it.
  await db.schema
    .createTable("working_week_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("days", sql`integer[]`, (col) => col.notNull())
    .addColumn("removed", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  await db.schema
    .createIndex("working_week_copies_country_idx")
    .on("working_week_copies")
    .column("country")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("working_week_copies").execute();
}
