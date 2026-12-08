import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Each Country's Regions, as Sync last took them from HolidayAPI's
  // Countries. Sync adds and renames them, and never removes one. A grouping
  // of Regions, such as England and Wales, is never one.
  await db.schema
    .createTable("regions")
    // The Region's ISO 3166-2 code, uppercase, such as `GB-ENG`.
    .addColumn("code", "text", (col) =>
      col.primaryKey().check(sql`code ~ '^[A-Z]{2}-[A-Z0-9]+$'`),
    )
    // Its Country's ISO 3166-1 alpha-2 code, the code's own prefix.
    .addColumn("country", "text", (col) =>
      col.notNull().check(sql`country = left(code, 2)`),
    )
    // Its English name.
    .addColumn("name", "text", (col) => col.notNull())
    .execute();

  await db.schema
    .createIndex("regions_country_idx")
    .on("regions")
    .column("country")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("regions").execute();
}
