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
  // A Country's Working week (ADR 0053): one row per Country ever set, its
  // working days the ISO weekdays it works, 1 (Monday) to 7 (Sunday), at
  // least one. A removed one is kept, so its History reads on by its id if
  // it's added back. Expand only (ADR 0012): a server a deploy behind
  // never reads it.
  await db.schema
    .createTable("working_weeks")
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    .addColumn("country", "text", (col) =>
      col.notNull().check(sql`country ~ '^[A-Z]{2}$'`),
    )
    .addColumn("days", sql`integer[]`, (col) => col.notNull())
    .addColumn("removed", "boolean", (col) => col.notNull().defaultTo(false))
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
    // At least one day, each an ISO weekday: `<@` never matches a null.
    .addCheckConstraint(
      "working_weeks_days_check",
      sql`cardinality(days) >= 1 and days <@ array[1, 2, 3, 4, 5, 6, 7]`,
    )
    .addUniqueConstraint("working_weeks_country_key", ["country"])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("working_weeks").execute();
}
