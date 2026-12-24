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
  // An Adjustment to an Occasion (ADR 0103): a signed amount in the unit
  // the Occasion fixed, which the foreign key holds it to for good (in
  // hours its minutes, in Working days halves, in anything else whole
  // days), with a reason the Worker reads. Never of its Deadline. No
  // version, no Change, no Event: it names its own Author. Expand only
  // (ADR 0012): a new table the old server never reads.
  await db.schema
    .alterTable("occasions")
    .addUniqueConstraint("occasions_id_unit_key", ["id", "unit"])
    .execute();
  await db.schema
    .createTable("occasion_adjustments")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("occasion_id", "text", (col) => col.notNull())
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
    .addForeignKeyConstraint(
      "occasion_adjustments_occasion_unit_fkey",
      ["occasion_id", "unit"],
      "occasions",
      ["id", "unit"],
    )
    .addCheckConstraint(
      "occasion_adjustments_unit_amount_check",
      sql`
        case when unit = 'hours'
          then amount is null and amount_minutes is not null
          else amount is not null and amount_minutes is null
            and (unit = 'days' or amount = trunc(amount)) end
      `,
    )
    .execute();
  await sql`create index occasion_adjustments_occasion_id_idx on occasion_adjustments (occasion_id)`.execute(
    db,
  );

  // Insert-only, whoever writes: countered by another, never changed or
  // removed.
  await sql`
    create function occasion_adjustments_insert_only() returns trigger language plpgsql as $$
    begin
      raise exception 'an Adjustment is never changed or removed: counter it with another'
        using errcode = 'restrict_violation';
    end
    $$
  `.execute(db);
  await sql`
    create trigger occasion_adjustments_insert_only before update or delete on occasion_adjustments
    for each row execute function occasion_adjustments_insert_only()
  `.execute(db);
  await sql`
    create trigger occasion_adjustments_no_truncate before truncate on occasion_adjustments
    for each statement execute function occasion_adjustments_insert_only()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("occasion_adjustments").execute();
  await sql`drop function occasion_adjustments_insert_only()`.execute(db);
  await db.schema
    .alterTable("occasions")
    .dropConstraint("occasions_id_unit_key")
    .execute();
}
