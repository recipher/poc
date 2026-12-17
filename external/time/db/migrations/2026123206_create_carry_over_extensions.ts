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
  // An Administrator's extension of a part of a Carry-over's use-by date
  // (ADR 0088), as Austria's Karenz needs: of one of its Tier parts, or
  // of one of its other parts (Protected, or passing through), by signed
  // calendar days, with a reason the Worker reads. Its part's date is the
  // stored one plus every extension of it, worked out when read. No
  // version, no Change, no Event: it names its own Author, as an
  // Adjustment to an Arrival does. Expand only (ADR 0012): a new table
  // the old server never reads; it reads the stored dates, as before.
  await db.schema
    .createTable("carry_over_extensions")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("carry_over_id", "text", (col) =>
      col.notNull().references("carry_overs.id").onDelete("cascade"),
    )
    .addColumn("tier", "smallint", (col) => col.check(sql`tier in (1, 2)`))
    .addColumn("part_id", "text", (col) =>
      col.references("carry_over_protected_days.id").onDelete("cascade"),
    )
    .addColumn("extension_days", "integer", (col) =>
      col.notNull().check(sql`extension_days <> 0`),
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
      "carry_over_extensions_part_check",
      sql`(tier is null) <> (part_id is null)`,
    )
    .execute();
  await sql`create index carry_over_extensions_carry_over_idx on carry_over_extensions (carry_over_id)`.execute(
    db,
  );

  // Never changed: countered by another. Removed only with its
  // Carry-over, which only the owner ever deletes.
  await sql`
    create function carry_over_extensions_insert_only() returns trigger language plpgsql as $$
    begin
      raise exception 'an extension is never changed: counter it with another'
        using errcode = 'restrict_violation';
    end
    $$
  `.execute(db);
  await sql`
    create trigger carry_over_extensions_insert_only before update on carry_over_extensions
    for each row execute function carry_over_extensions_insert_only()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("carry_over_extensions").execute();
  await sql`drop function carry_over_extensions_insert_only()`.execute(db);
}
