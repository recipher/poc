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
  // An Adjustment to a Worker's Rolling periods of a Type (ADR 0103): a
  // signed amount on a date, in the unit the Type counted in when it was
  // made (in hours its minutes, else Working days in halves), with a reason
  // the Worker reads. A table of its own, so a Leave year's Adjustments are
  // never read as one. No version, no Change, no Event: it names its own
  // Author. Expand only (ADR 0012): the old server never reads it.
  await db.schema
    .createTable("rolling_adjustments")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("worker_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull().references("types.id"))
    .addColumn("date", "date", (col) => col.notNull())
    .addColumn("unit", "text", (col) => col.notNull())
    .addColumn("amount", sql`numeric(5, 1)`, (col) =>
      col.check(sql`amount <> 0 and amount * 2 = trunc(amount * 2)`),
    )
    .addColumn("amount_minutes", "integer", (col) =>
      col.check(sql`amount_minutes <> 0`),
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
    .addCheckConstraint(
      "rolling_adjustments_unit_amount_check",
      sql`
        (unit = 'days' and amount is not null and amount_minutes is null)
        or (unit = 'hours' and amount is null and amount_minutes is not null)
      `,
    )
    .execute();
  await sql`create index rolling_adjustments_worker_id_idx on rolling_adjustments (worker_id, type_id)`.execute(
    db,
  );
  await sql`create index rolling_adjustments_made_at_idx on rolling_adjustments (made_at desc, id desc)`.execute(
    db,
  );

  // Insert-only, whoever writes: countered by another, never changed or
  // removed.
  await sql`
    create function rolling_adjustments_insert_only() returns trigger language plpgsql as $$
    begin
      raise exception 'an Adjustment is never changed or removed: counter it with another'
        using errcode = 'restrict_violation';
    end
    $$
  `.execute(db);
  await sql`
    create trigger rolling_adjustments_insert_only before update or delete on rolling_adjustments
    for each row execute function rolling_adjustments_insert_only()
  `.execute(db);
  await sql`
    create trigger rolling_adjustments_no_truncate before truncate on rolling_adjustments
    for each statement execute function rolling_adjustments_insert_only()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("rolling_adjustments").execute();
  await sql`drop function rolling_adjustments_insert_only()`.execute(db);
}
