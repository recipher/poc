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
  // An Occasion (ADR 0103): one thing that happened, or will, to a Worker,
  // that Time off of one Type is for, by its date, with the whole setting
  // their Effective Policy gave it when it was made: its unit, its
  // Allowance (both columns null for no fixed amount), whether that's
  // pro-rated, and the Full-time week it's pro-rated against. Made in the
  // same write as its first Time off, never alone. It has no state.
  // `worker_id` is a Worker's id in Worker, with no foreign key to Time's
  // Copy. Expand only (ADR 0012): a new table the old server never reads.
  await db.schema
    .createTable("occasions")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("worker_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull().references("types.id"))
    .addColumn("date", "date", (col) => col.notNull())
    .addColumn("unit", "text", (col) =>
      col.notNull().check(sql`unit in ('days', 'hours', 'weeks')`),
    )
    .addColumn("allowance", sql`numeric(4, 1)`, (col) =>
      col.check(sql`allowance >= 0 and allowance * 2 = trunc(allowance * 2)`),
    )
    .addColumn("allowance_minutes", "integer", (col) =>
      col.check(sql`allowance_minutes >= 0`),
    )
    .addColumn("pro_rate", "boolean", (col) => col.notNull())
    .addColumn("full_time_week_days", "integer", (col) =>
      col.notNull().check(sql`full_time_week_days between 1 and 7`),
    )
    .addColumn("full_time_week_minutes", "integer", (col) => col.notNull())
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
      "occasions_full_time_week_check",
      sql`full_time_week_minutes between 1 and full_time_week_days * 1440`,
    )
    .addCheckConstraint(
      "occasions_amount_check",
      sql`
        case when unit = 'hours' then allowance is null
          else allowance_minutes is null end
        and (unit <> 'weeks' or (not pro_rate
          and (allowance = trunc(allowance)) is not false))
      `,
    )
    // What `time_off` points at, so its Occasion is of its own Worker and
    // Type.
    .addUniqueConstraint("occasions_id_worker_id_type_id_key", [
      "id",
      "worker_id",
      "type_id",
    ])
    .execute();
  await sql`create index occasions_worker_id_idx on occasions (worker_id)`.execute(
    db,
  );
  await sql`
    create function occasions_whose_kept() returns trigger language plpgsql as $$
    begin
      if new.worker_id is distinct from old.worker_id
        or new.type_id is distinct from old.type_id then
        raise exception 'an Occasion''s Worker and Type never change'
          using errcode = 'restrict_violation';
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger occasions_whose_kept before update on occasions
    for each row execute function occasions_whose_kept()
  `.execute(db);

  // Time off for an Occasion points at it, for good, and is never for an
  // Arrival too. Null for any other Time off, which is all the server a
  // deploy behind writes.
  await db.schema
    .alterTable("time_off")
    .addColumn("occasion_id", "text")
    .execute();
  await db.schema
    .alterTable("time_off")
    .addForeignKeyConstraint(
      "time_off_occasion_fkey",
      ["occasion_id", "worker_id", "type_id"],
      "occasions",
      ["id", "worker_id", "type_id"],
    )
    .execute();
  await db.schema
    .alterTable("time_off")
    .addCheckConstraint(
      "time_off_arrival_or_occasion_check",
      sql`arrival_id is null or occasion_id is null`,
    )
    .execute();
  await sql`create index time_off_occasion_id_idx on time_off (occasion_id) where occasion_id is not null`.execute(
    db,
  );
  await sql`
    create function time_off_occasion_kept() returns trigger language plpgsql as $$
    begin
      if new.occasion_id is distinct from old.occasion_id then
        raise exception 'Time off''s Occasion never changes'
          using errcode = 'restrict_violation';
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger time_off_occasion_kept before update on time_off
    for each row execute function time_off_occasion_kept()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger time_off_occasion_kept on time_off`.execute(db);
  await sql`drop function time_off_occasion_kept()`.execute(db);
  await db.schema.alterTable("time_off").dropColumn("occasion_id").execute();
  await db.schema.dropTable("occasions").execute();
  await sql`drop function occasions_whose_kept()`.execute(db);
}
