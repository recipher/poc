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
  // An Adjustment (ADR 0069): signed days in halves, never 0, an
  // Administrator added to or took from a Worker's Entitlement of a Type,
  // with a reason, anchored to the first day of the Leave year it was made
  // for, so it counts in whichever Leave year contains that day if Leave
  // years move. No version, no Change, no Event: screens read it directly.
  // `worker_id` is a Worker's id in Worker, with no foreign key to Time's
  // Copy. Expand only (ADR 0012): a new table the old server never reads.
  await db.schema
    .createTable("adjustments")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("worker_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull().references("types.id"))
    .addColumn("days", sql`numeric(4, 1)`, (col) =>
      col.notNull().check(sql`days <> 0 and days * 2 = trunc(days * 2)`),
    )
    .addColumn("reason", "text", (col) =>
      col.notNull().check(sql`btrim(reason) <> ''`),
    )
    .addColumn("leave_year_start", "date", (col) => col.notNull())
    .addColumn("made_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("made_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("made_by")),
    )
    .execute();
  await sql`create index adjustments_worker_id_idx on adjustments (worker_id, type_id)`.execute(
    db,
  );
  await sql`create index adjustments_made_at_idx on adjustments (made_at desc, id desc)`.execute(
    db,
  );

  // Insert-only, whoever writes: an Adjustment is countered by another,
  // never changed or removed.
  await sql`
    create function adjustments_insert_only() returns trigger language plpgsql as $$
    begin
      raise exception 'an Adjustment is never changed or removed: counter it with another'
        using errcode = 'restrict_violation';
    end
    $$
  `.execute(db);
  await sql`
    create trigger adjustments_insert_only before update or delete on adjustments
    for each row execute function adjustments_insert_only()
  `.execute(db);
  await sql`
    create trigger adjustments_no_truncate before truncate on adjustments
    for each statement execute function adjustments_insert_only()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("adjustments").execute();
  await sql`drop function adjustments_insert_only()`.execute(db);
}
