import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The key figures, in the order the dashboard shows them. `value` is
  // shown as it is, preformatted, such as `£48,250`.
  await db.schema
    .createTable("stats")
    .addColumn("position", "smallint", (col) => col.primaryKey())
    .addColumn("label", "text", (col) => col.notNull())
    .addColumn("value", "text", (col) => col.notNull())
    .addColumn("change", "text", (col) => col.notNull())
    .execute();

  await db.schema
    .createTable("activity")
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    .addColumn("at", "timestamptz", (col) => col.notNull())
    .addColumn("text", "text", (col) => col.notNull())
    .execute();

  // Jobs completed each day of the week, by ISO weekday: 1 is Monday.
  await db.schema
    .createTable("week")
    .addColumn("day", "smallint", (col) =>
      col.primaryKey().check(sql`day between 1 and 7`),
    )
    .addColumn("jobs", "integer", (col) => col.notNull().check(sql`jobs >= 0`))
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("week").execute();
  await db.schema.dropTable("activity").execute();
  await db.schema.dropTable("stats").execute();
}
