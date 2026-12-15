import { sql, type Kysely } from "kysely";

/** Holds the `id`, `name` and `email` strings an Author has. */
const isAuthor = (column: string) =>
  sql.raw(
    `coalesce(${["id", "name", "email"]
      .map((key) => `jsonb_typeof(${column} -> '${key}') = 'string'`)
      .join(" and ")}, false)`,
  );

/** A ULID's shape, Crockford's base 32. */
const ulid = sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A day of a Worker's Timesheet (ADR 0077), one row per Worker and date
  // ever recorded: its Stretches, in order of their starts, each
  // `{ start, end }` as `HH:MM` on the Worker's own clock with no zone, a
  // list replaced whole on each save; or Not worked; or neither, once
  // emptied. Its own id names its History (ADR 0018). `worker_id` is a
  // Worker's id in Worker, with no foreign key to Time's Copy. Expand only
  // (ADR 0012): a new table the old server never reads.
  await db.schema
    .createTable("timesheet_days")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("worker_id", "text", (col) => col.notNull())
    .addColumn("date", "date", (col) => col.notNull())
    .addColumn("stretches", "jsonb", (col) =>
      col
        .notNull()
        .defaultTo(sql`'[]'::jsonb`)
        .check(sql`jsonb_typeof(stretches) = 'array'`),
    )
    .addColumn("not_worked", "boolean", (col) => col.notNull().defaultTo(false))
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
    // Stretches or Not worked, never both.
    .addCheckConstraint(
      "timesheet_days_not_worked_check",
      sql`not (not_worked and jsonb_array_length(stretches) > 0)`,
    )
    .addUniqueConstraint("timesheet_days_worker_id_date_key", [
      "worker_id",
      "date",
    ])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("timesheet_days").execute();
}
