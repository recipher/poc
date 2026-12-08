import { sql, type Kysely } from "kysely";

/** Holds the `id`, `name` and `email` strings an Author has. */
const isAuthor = (column: string) =>
  sql.raw(
    `coalesce(${["id", "name", "email"]
      .map((key) => `jsonb_typeof(${column} -> '${key}') = 'string'`)
      .join(" and ")}, false)`,
  );

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Every Holiday, Synced or Added, in every Country and year. Removed is a
  // flag, never a delete.
  await db.schema
    .createTable("holidays")
    // Our own id, a ULID, never HolidayAPI's.
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    // The Country's ISO 3166-1 alpha-2 code, uppercase.
    .addColumn("country", "text", (col) =>
      col.notNull().check(sql`country ~ '^[A-Z]{2}$'`),
    )
    .addColumn("year", "integer", (col) => col.notNull())
    // The shown values.
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("date", "date", (col) => col.notNull())
    // Only when it isn't the date.
    .addColumn("observed", "date")
    // The Regions' ISO 3166-2 codes: none means nationwide.
    .addColumn("regions", sql`text[]`, (col) =>
      col.notNull().defaultTo(sql`'{}'`),
    )
    // HolidayAPI's uuid, stable per Country across years: none for an Added
    // Holiday.
    .addColumn("uuid", "text")
    // What the last Sync said, none for an Added Holiday: the values, and
    // whether HolidayAPI still lists it.
    .addColumn("synced_name", "text")
    .addColumn("synced_date", "date")
    .addColumn("synced_observed", "date")
    .addColumn("synced_regions", sql`text[]`)
    .addColumn("synced_listed", "boolean")
    // The markers.
    .addColumn("corrected", "boolean", (col) => col.notNull().defaultTo(false))
    .addColumn("removed", "boolean", (col) => col.notNull().defaultTo(false))
    .addColumn("dropped", "boolean", (col) => col.notNull().defaultTo(false))
    .addColumn("version", "integer", (col) => col.notNull().defaultTo(1))
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("created_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("created_by")),
    )
    .addColumn("updated_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("updated_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("updated_by")),
    )
    // A Holiday is in the year its date is in.
    .addCheckConstraint(
      "holidays_date_in_year",
      sql`extract(year from date) = year`,
    )
    .addCheckConstraint(
      "holidays_observed_not_date",
      sql`observed is distinct from date`,
    )
    .execute();

  // A Synced Holiday is one of HolidayAPI's in one Country and year. Added
  // ones have no uuid, and nulls are distinct.
  await db.schema
    .createIndex("holidays_country_uuid_year_key")
    .on("holidays")
    .columns(["country", "uuid", "year"])
    .unique()
    .execute();

  // A Country's year, in date order.
  await db.schema
    .createIndex("holidays_country_year_date_idx")
    .on("holidays")
    .columns(["country", "year", "date"])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("holidays").execute();
}
