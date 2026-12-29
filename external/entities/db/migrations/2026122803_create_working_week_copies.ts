import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Entities' read-only Copy of Holidays' Working weeks (ADR 0122), one row
  // a Country, kept by its `Working week …` Events by `version`: its working
  // days as ISO weekdays, 1 (Monday) to 7 (Sunday), and whether it's
  // removed. No check constraints on the values, since Holidays decides
  // them, and rows are never deleted. Expand only (ADR 0012): a server a
  // deploy behind never reads it, and keeps `working_weeks`.
  await db.schema
    .createTable("working_week_copies")
    .addColumn("country", "text", (col) => col.primaryKey())
    .addColumn("days", sql`integer[]`, (col) => col.notNull())
    .addColumn("removed", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();

  // Entities' own, at version 0, so each Country's stands until Holidays
  // first announces it, at version 1 or more.
  await sql`
    insert into working_week_copies (country, days, removed, version)
    select country, days, removed, 0 from working_weeks`.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("working_week_copies").execute();
}
