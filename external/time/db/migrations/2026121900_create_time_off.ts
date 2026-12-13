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
  // Time off, Leave and Absence alike (ADRs 0066, 0067, 0070): a Worker's,
  // of a Type, in a state, from its first day to its last (null for no end
  // date), with its Half days at its ends. Who decided it, when and why
  // come from History. `worker_id` is a Worker's id in Worker, with no
  // foreign key to Time's Copy. Expand only (ADR 0012): a new table the
  // old server never reads.
  await db.schema
    .createTable("time_off")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("worker_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull().references("types.id"))
    .addColumn("state", "text", (col) =>
      col
        .notNull()
        .check(
          sql`state in ('requested', 'approved', 'declined', 'cancelled', 'recorded')`,
        ),
    )
    .addColumn("first_day", "date", (col) => col.notNull())
    .addColumn("last_day", "date")
    .addColumn("starts_afternoon", "boolean", (col) =>
      col.notNull().defaultTo(false),
    )
    .addColumn("ends_morning", "boolean", (col) =>
      col.notNull().defaultTo(false),
    )
    // Its half-day slots, two a day from 1970-01-01, the morning's even:
    // what no two Standing pieces of one Worker's Time off may share. No
    // upper bound while it has no end date.
    .addColumn("slots", "int4range", (col) =>
      col
        .generatedAlwaysAs(
          sql`int4range(
          (first_day - date '1970-01-01') * 2 + starts_afternoon::int,
          (last_day - date '1970-01-01') * 2 + (not ends_morning)::int,
          '[]'
        )`,
        )
        .stored(),
    )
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
    .addCheckConstraint(
      "time_off_days_check",
      sql`last_day is null or last_day >= first_day`,
    )
    // One day is all day, the morning or the afternoon.
    .addCheckConstraint(
      "time_off_one_day_check",
      sql`not (first_day = last_day and starts_afternoon and ends_morning)`,
    )
    // No end date only for Recorded Time off, never ending at midday.
    .addCheckConstraint(
      "time_off_open_check",
      sql`last_day is not null or (state = 'recorded' and not ends_morning)`,
    )
    .execute();
  await sql`create index time_off_worker_id_idx on time_off (worker_id, first_day)`.execute(
    db,
  );
  // One Open Absence per Worker at a time.
  await sql`create unique index time_off_open_key on time_off (worker_id) where last_day is null and state = 'recorded'`.execute(
    db,
  );

  // No two Standing pieces of one Worker's Time off with an end date share
  // a half day (ADR 0067). The constraint needs `btree_gist`, a trusted
  // extension the database's owner may create, locally and on Aurora. Only
  // where it's available: `npm run db:types` migrates an in-memory PGlite
  // without it, and the constraint changes no column's type.
  await sql`
    do $$ begin
      if exists (select from pg_available_extensions where name = 'btree_gist') then
        create extension if not exists btree_gist;
        alter table time_off add constraint time_off_no_overlap
          exclude using gist (worker_id with =, slots with &&)
          where (state in ('requested', 'approved', 'recorded') and last_day is not null);
      end if;
    end $$
  `.execute(db);

  // One row per counted Working day of a piece of Time off, 0.5 or 1
  // (ADR 0066), written for the whole span on entry or a change of dates.
  await db.schema
    .createTable("time_off_days")
    .addColumn("time_off_id", "text", (col) =>
      col.notNull().references("time_off.id"),
    )
    .addColumn("date", "date", (col) => col.notNull())
    .addColumn("amount", sql`numeric(2, 1)`, (col) =>
      col.notNull().check(sql`amount in (0.5, 1)`),
    )
    .addPrimaryKeyConstraint("time_off_days_pkey", ["time_off_id", "date"])
    .execute();

  // A Recount and a correction delete counted days: an exception to
  // `time_app` deleting nothing (ADR 0066). Guarded, as `npm run db:types`
  // migrates a database with no roles.
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'time_app') then
        grant delete on time_off_days to time_app;
      end if;
    end $$
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("time_off_days").execute();
  await db.schema.dropTable("time_off").execute();
}
