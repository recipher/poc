import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Time's read-only Copy of Holidays, one row per Country-year, exactly
  // Entities': kept by Holidays' snapshot Events (ADR 0055), each replacing
  // the row whole when its `version` is higher. `holidays` is the
  // snapshot's list as it came, each Holiday's name, date, optional
  // Observed date and Regions; an empty list is a Country-year held with no
  // Holidays. No check constraints on the values, since Holidays decides
  // them, and rows are never deleted. The seed's rows are at version 0, so
  // any real snapshot replaces them.
  await db.schema
    .createTable("holiday_country_years")
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("year", "integer", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .addColumn("holidays", "jsonb", (col) =>
      col.notNull().check(sql`jsonb_typeof(holidays) = 'array'`),
    )
    .addPrimaryKeyConstraint("holiday_country_years_pkey", ["country", "year"])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("holiday_country_years").execute();
}
