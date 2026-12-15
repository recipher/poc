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
  // An Arrival (ADR 0083): one Birth or Placement of a Worker's, with how
  // many children, its expected date and, once it's in, its actual one.
  // Made in the same write as the first Time off against it, never alone.
  // It has no state. `worker_id` is a Worker's id in Worker, with no
  // foreign key to Time's Copy. Expand only (ADR 0012): new tables the old
  // server never reads.
  await db.schema
    .createTable("arrivals")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("worker_id", "text", (col) => col.notNull())
    .addColumn("kind", "text", (col) =>
      col.notNull().check(sql`kind in ('birth', 'placement')`),
    )
    .addColumn("children", "smallint", (col) =>
      col.notNull().check(sql`children between 1 and 9`),
    )
    .addColumn("expected_date", "date", (col) => col.notNull())
    .addColumn("actual_date", "date")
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
    // What `time_off` points at, so its Arrival is its own Worker's.
    .addUniqueConstraint("arrivals_id_worker_id_key", ["id", "worker_id"])
    .execute();
  await sql`create index arrivals_worker_id_idx on arrivals (worker_id)`.execute(
    db,
  );

  // The per-Arrival setting an Arrival fixed for a Type, from the Worker's
  // Effective Policy on the day of that Type's first Time off against it
  // (ADR 0083): the columns `policy_types` holds it in. Written once.
  await db.schema
    .createTable("arrival_types")
    .addColumn("arrival_id", "text", (col) =>
      col.notNull().references("arrivals.id"),
    )
    .addColumn("type_id", "text", (col) => col.notNull().references("types.id"))
    .addColumn("unit", "text", (col) =>
      col.notNull().check(sql`unit in ('weeks', 'days')`),
    )
    .addColumn("allowance", sql`numeric(4, 1)`, (col) =>
      col.check(sql`allowance >= 0 and allowance * 2 = trunc(allowance * 2)`),
    )
    .addColumn("allowance_several", sql`numeric(4, 1)`, (col) =>
      col.check(
        sql`allowance_several >= 0 and allowance_several * 2 = trunc(allowance_several * 2)`,
      ),
    )
    .addColumn("window_opens_weeks", "smallint", (col) =>
      col.notNull().check(sql`window_opens_weeks between 0 and 52`),
    )
    .addColumn("window_closes", "smallint", (col) =>
      col.notNull().check(sql`window_closes >= 1`),
    )
    .addColumn("window_closes_unit", "text", (col) =>
      col
        .notNull()
        .check(sql`window_closes_unit in ('weeks', 'months', 'years')`),
    )
    .addColumn("most_blocks", "smallint", (col) =>
      col.check(sql`most_blocks between 1 and 99`),
    )
    .addColumn("fixed_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addPrimaryKeyConstraint("arrival_types_pkey", ["arrival_id", "type_id"])
    .addCheckConstraint(
      "arrival_types_check",
      sql`(allowance is not null or allowance_several is null)
        and window_closes <= case window_closes_unit
          when 'weeks' then 939 when 'months' then 216 else 18 end`,
    )
    .execute();

  // Written once, whoever writes: a wrong setting is put right by an
  // Adjustment, never by changing it.
  await sql`
    create function arrival_types_insert_only() returns trigger language plpgsql as $$
    begin
      raise exception 'an Arrival''s fixed setting is never changed or removed'
        using errcode = 'restrict_violation';
    end
    $$
  `.execute(db);
  await sql`
    create trigger arrival_types_insert_only before update or delete on arrival_types
    for each row execute function arrival_types_insert_only()
  `.execute(db);
  await sql`
    create trigger arrival_types_no_truncate before truncate on arrival_types
    for each statement execute function arrival_types_insert_only()
  `.execute(db);

  // Time off for an Arrival points at it, for good: with its Type, at the
  // setting the Arrival fixed for that Type, and at an Arrival of its own
  // Worker's. Null for Time off counted per Leave year or not at all, which
  // the server a deploy behind writes.
  await db.schema
    .alterTable("time_off")
    .addColumn("arrival_id", "text")
    .execute();
  await db.schema
    .alterTable("time_off")
    .addForeignKeyConstraint(
      "time_off_arrival_type_fkey",
      ["arrival_id", "type_id"],
      "arrival_types",
      ["arrival_id", "type_id"],
    )
    .execute();
  await db.schema
    .alterTable("time_off")
    .addForeignKeyConstraint(
      "time_off_arrival_worker_fkey",
      ["arrival_id", "worker_id"],
      "arrivals",
      ["id", "worker_id"],
    )
    .execute();
  await sql`create index time_off_arrival_id_idx on time_off (arrival_id) where arrival_id is not null`.execute(
    db,
  );
  await sql`
    create function time_off_arrival_kept() returns trigger language plpgsql as $$
    begin
      if new.arrival_id is distinct from old.arrival_id then
        raise exception 'Time off''s Arrival never changes'
          using errcode = 'restrict_violation';
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger time_off_arrival_kept before update on time_off
    for each row execute function time_off_arrival_kept()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger time_off_arrival_kept on time_off`.execute(db);
  await sql`drop function time_off_arrival_kept()`.execute(db);
  await db.schema.alterTable("time_off").dropColumn("arrival_id").execute();
  await db.schema.dropTable("arrival_types").execute();
  await sql`drop function arrival_types_insert_only()`.execute(db);
  await db.schema.dropTable("arrivals").execute();
}
