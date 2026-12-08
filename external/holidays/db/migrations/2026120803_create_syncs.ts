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
  // Every Sync run, of any year, kept for good: the Sync page shows each
  // year's latest, and a run history can come later without a migration.
  await db.schema
    .createTable("syncs")
    // Its own id, a ULID: the `Sync finished` Event's `id`.
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    .addColumn("year", "integer", (col) => col.notNull())
    // The Administrator who started it.
    .addColumn("started_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("started_by")),
    )
    .addColumn("started_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    // None while it runs.
    .addColumn("finished_at", "timestamptz")
    .addColumn("outcome", "text", (col) =>
      col.check(
        sql`outcome in ('finished', 'finished-with-failures', 'failed')`,
      ),
    )
    // Why a failed run stopped: HolidayAPI refused our licence or quota, or
    // our key, something else went wrong, or it stopped responding.
    .addColumn("reason", "text", (col) =>
      col.check(
        sql`reason in ('licence', 'key-refused', 'other', 'stopped-responding')`,
      ),
    )
    // The Holidays it added, updated, dropped and kept as changed by hand.
    .addColumn("added", "integer", (col) => col.notNull().defaultTo(0))
    .addColumn("updated", "integer", (col) => col.notNull().defaultTo(0))
    .addColumn("dropped", "integer", (col) => col.notNull().defaultTo(0))
    .addColumn("kept", "integer", (col) => col.notNull().defaultTo(0))
    // The Countries done (failed ones included), failed, and in all.
    .addColumn("countries_done", "integer", (col) => col.notNull().defaultTo(0))
    .addColumn("countries_failed", "integer", (col) =>
      col.notNull().defaultTo(0),
    )
    .addColumn("countries_total", "integer", (col) =>
      col.notNull().defaultTo(0),
    )
    // The failed Countries, in the order they failed, each with its reason.
    .addColumn("failures", "jsonb", (col) =>
      col
        .notNull()
        .defaultTo(sql`'[]'::jsonb`)
        .check(sql`jsonb_typeof(failures) = 'array'`),
    )
    .addCheckConstraint(
      "syncs_finished_with_outcome",
      sql`(outcome is null) = (finished_at is null)`,
    )
    .addCheckConstraint(
      "syncs_reason_only_when_failed",
      sql`(reason is not null) = (outcome is not distinct from 'failed')`,
    )
    .execute();

  // One running Sync at a time, across every year.
  await sql`create unique index syncs_one_running_key on syncs ((true)) where outcome is null`.execute(
    db,
  );

  // Each year's runs, newest first.
  await db.schema
    .createIndex("syncs_year_started_at_idx")
    .on("syncs")
    .columns(["year", "started_at desc"])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("syncs").execute();
}
