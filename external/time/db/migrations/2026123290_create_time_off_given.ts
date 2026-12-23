import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The day each day of a piece of Time off was given (ADR 0100), held per
  // run of its dates: every day of its span, counted or not, falls in one
  // run, from its first day to its last (null for Open Absence's days
  // still to come), with the day those days were given, Time's today on
  // the write that asked for, recorded or added them. Expand only (ADR
  // 0012): a new table the old server never reads or writes; Time off it
  // writes meanwhile has no runs, and reads as given on its `created_at`.
  await db.schema
    .createTable("time_off_given")
    .addColumn("time_off_id", "text", (col) =>
      col.notNull().references("time_off.id"),
    )
    .addColumn("first_day", "date", (col) => col.notNull())
    .addColumn("last_day", "date")
    .addColumn("given_on", "date", (col) => col.notNull())
    .addPrimaryKeyConstraint("time_off_given_pkey", [
      "time_off_id",
      "first_day",
    ])
    .addCheckConstraint(
      "time_off_given_days_check",
      sql`last_day is null or last_day >= first_day`,
    )
    .execute();

  // Time off from before this is wholly given on the UTC date of its
  // `created_at`, every day it covers.
  await sql`
    insert into time_off_given (time_off_id, first_day, last_day, given_on)
    select id, first_day, last_day, (created_at at time zone 'UTC')::date
    from time_off
  `.execute(db);

  // A change of dates gives days back, removing their runs: an exception
  // to `time_app` deleting nothing. Guarded, as `npm run db:types`
  // migrates a database with no roles.
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'time_app') then
        grant delete on time_off_given to time_app;
      end if;
    end $$
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("time_off_given").execute();
}
