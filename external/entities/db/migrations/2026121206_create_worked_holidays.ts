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
  // A Party's Worked Holidays (ADR 0063): one date it works, though it's
  // one of its Holidays, kept by date rather than by Holiday, belonging to
  // exactly one Legal Entity or Payroll provider, at most one per Party and
  // date. That a date isn't both a Closure and a Worked Holiday for one
  // Party is kept by their writes, which lock the Party's row first. Each
  // add or remove is a Change in its Party's History, so a row holds no
  // version of its own. Expand only (ADR 0012): a server a deploy behind
  // never reads it.
  await db.schema
    .createTable("worked_holidays")
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    .addColumn("legal_entity_id", "text", (col) =>
      col.references("legal_entities.id"),
    )
    .addColumn("payroll_provider_id", "text", (col) =>
      col.references("payroll_providers.id"),
    )
    .addColumn("date", "date", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("created_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("created_by")),
    )
    .addCheckConstraint(
      "worked_holidays_party_check",
      sql`num_nonnulls(legal_entity_id, payroll_provider_id) = 1`,
    )
    .addUniqueConstraint("worked_holidays_legal_entity_date_key", [
      "legal_entity_id",
      "date",
    ])
    .addUniqueConstraint("worked_holidays_payroll_provider_date_key", [
      "payroll_provider_id",
      "date",
    ])
    .execute();

  // Restoring a Holiday deletes its Worked Holiday, as removing a Closure
  // deletes it (see `2026121205_create_closures`).
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'entities_app') then
        grant delete on worked_holidays to entities_app;
      end if;
    end $$
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("worked_holidays").execute();
}
