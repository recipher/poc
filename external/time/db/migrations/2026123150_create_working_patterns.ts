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
  // A Worker's Working pattern (ADR 0086): a cycle of one to four weeks,
  // Monday to Sunday, each day's length in minutes, net of breaks, zero
  // for a day not worked, in force from `from_date` until the Worker's
  // next one's. Week 1 is the week containing `from_date`. At most one a
  // date. Its own id names its History. `worker_id` is a Worker's id in
  // Worker, with no foreign key to Time's Copy. Expand only (ADR 0012): a
  // new table the old server never reads.
  await db.schema
    .createTable("working_patterns")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("worker_id", "text", (col) => col.notNull())
    .addColumn("from_date", "date", (col) => col.notNull())
    .addColumn("weeks", "integer", (col) =>
      col.notNull().check(sql`weeks between 1 and 4`),
    )
    .addColumn("minutes", sql`integer[]`, (col) => col.notNull())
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
    // A length a day of the cycle, Monday first, one dimension.
    .addCheckConstraint(
      "working_patterns_days_check",
      sql`array_ndims(minutes) = 1 and cardinality(minutes) = weeks * 7`,
    )
    // Each day from nothing to a whole day, and none missing.
    .addCheckConstraint(
      "working_patterns_lengths_check",
      sql`0 <= all(minutes) and 1440 >= all(minutes) and array_position(minutes, null) is null`,
    )
    // At least one day worked.
    .addCheckConstraint("working_patterns_worked_check", sql`0 < any(minutes)`)
    .addUniqueConstraint("working_patterns_worker_id_from_date_key", [
      "worker_id",
      "from_date",
    ])
    .execute();

  // An Approver removes a pattern entered by mistake: an exception to
  // `time_app` deleting nothing. Its History stays. The role step runs
  // before the migrations, so the role is there, but not where `npm run
  // db:types` migrates a database of its own, which has no roles.
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'time_app') then
        grant delete on working_patterns to time_app;
      end if;
    end $$
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("working_patterns").execute();
}
