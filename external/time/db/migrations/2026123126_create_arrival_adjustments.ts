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
  // An Adjustment to an Arrival (ADR 0083): for one Type it has fixed a
  // setting for, an amount in that setting's unit (signed, counted days:
  // calendar days for weeks, Working days in halves otherwise), days
  // added to its Window's close (signed), or both, with a reason the
  // Worker reads. Apart from `adjustments`, whose rows need a Leave year.
  // No version, no Change, no Event: it names its own Author. Expand only
  // (ADR 0012): a new table the old server never reads.
  await db.schema
    .createTable("arrival_adjustments")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("arrival_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull())
    .addColumn("amount", sql`numeric(5, 1)`, (col) =>
      col.check(sql`amount <> 0 and amount * 2 = trunc(amount * 2)`),
    )
    .addColumn("extension_days", "integer", (col) =>
      col.check(sql`extension_days <> 0`),
    )
    .addColumn("reason", "text", (col) =>
      col.notNull().check(sql`btrim(reason) <> ''`),
    )
    .addColumn("made_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("made_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("made_by")),
    )
    .addForeignKeyConstraint(
      "arrival_adjustments_arrival_type_fkey",
      ["arrival_id", "type_id"],
      "arrival_types",
      ["arrival_id", "type_id"],
    )
    .addCheckConstraint(
      "arrival_adjustments_something_check",
      sql`amount is not null or extension_days is not null`,
    )
    .execute();
  await sql`create index arrival_adjustments_arrival_idx on arrival_adjustments (arrival_id, type_id)`.execute(
    db,
  );

  // Insert-only, whoever writes: countered by another, never changed or
  // removed.
  await sql`
    create function arrival_adjustments_insert_only() returns trigger language plpgsql as $$
    begin
      raise exception 'an Adjustment is never changed or removed: counter it with another'
        using errcode = 'restrict_violation';
    end
    $$
  `.execute(db);
  await sql`
    create trigger arrival_adjustments_insert_only before update or delete on arrival_adjustments
    for each row execute function arrival_adjustments_insert_only()
  `.execute(db);
  await sql`
    create trigger arrival_adjustments_no_truncate before truncate on arrival_adjustments
    for each statement execute function arrival_adjustments_insert_only()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("arrival_adjustments").execute();
  await sql`drop function arrival_adjustments_insert_only()`.execute(db);
}
