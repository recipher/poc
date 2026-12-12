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
  // A Party's Closures (ADR 0063): one date it doesn't work, with a name
  // if one is given, belonging to exactly one Legal Entity or Payroll
  // provider, at most one per Party and date. Each add or remove is a
  // Change in its Party's History, so a row holds no version of its own.
  // Expand only (ADR 0012): a server a deploy behind never reads it.
  await db.schema
    .createTable("closures")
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
    // No blank name: none is null.
    .addColumn("name", "text", (col) => col.check(sql`btrim(name) <> ''`))
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("created_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("created_by")),
    )
    .addCheckConstraint(
      "closures_party_check",
      sql`num_nonnulls(legal_entity_id, payroll_provider_id) = 1`,
    )
    .addUniqueConstraint("closures_legal_entity_date_key", [
      "legal_entity_id",
      "date",
    ])
    .addUniqueConstraint("closures_payroll_provider_date_key", [
      "payroll_provider_id",
      "date",
    ])
    .execute();

  // Removing a Closure deletes it: an exception to `entities_app` deleting
  // only from its outbox and Drafts. The role step never revokes it, and
  // runs before the migrations, so the role is there, but not where `npm
  // run db:types` migrates a database of its own, which has no roles.
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'entities_app') then
        grant delete on closures to entities_app;
      end if;
    end $$
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("closures").execute();
}
