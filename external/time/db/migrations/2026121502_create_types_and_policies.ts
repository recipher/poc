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
  // A Type of time off (ADR 0070): global, in one Family for good, Archived
  // rather than deleted. Expand only (ADR 0012): a new table the old server
  // never reads.
  await db.schema
    .createTable("types")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("name", "text", (col) =>
      col.notNull().check(sql`btrim(name) <> ''`),
    )
    .addColumn("family", "text", (col) =>
      col.notNull().check(sql`family in ('leave', 'absence')`),
    )
    .addColumn("archived", "boolean", (col) => col.notNull().defaultTo(false))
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
    .execute();

  // A name is unique across every Type, ignoring case, Archived ones
  // included.
  await sql`create unique index types_name_key on types (lower(name))`.execute(
    db,
  );

  // A Type's Family never changes, whoever writes.
  await sql`
    create function types_family_fixed() returns trigger language plpgsql as $$
    begin
      if new.family <> old.family then
        raise exception 'a Type''s Family never changes'
          using errcode = 'check_violation';
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger types_family_fixed before update of family on types
    for each row execute function types_family_fixed()
  `.execute(db);

  // A Policy, at one of three layers, told apart by which of `country` and
  // `account_id` are null: the Default (both), a Country Policy (`country`
  // alone) and an Account Policy (both set). `account_id` is an Account's
  // id in Worker, with no foreign key to Time's Copy. The Leave year's day
  // and month are set together, null meaning "from the layer above"; the
  // Default's is never null and the Default is never removed. A removed
  // Policy is revived under the same id.
  await db.schema
    .createTable("policies")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("country", "text", (col) =>
      col.check(sql`country ~ '^[A-Z]{2}$'`),
    )
    .addColumn("account_id", "text")
    .addColumn("leave_year_month", "smallint", (col) =>
      col.check(sql`leave_year_month between 1 and 12`),
    )
    .addColumn("leave_year_day", "smallint", (col) =>
      col.check(sql`leave_year_day between 1 and 28`),
    )
    .addColumn("removed", "boolean", (col) => col.notNull().defaultTo(false))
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
      "policies_layer_check",
      sql`account_id is null or country is not null`,
    )
    .addCheckConstraint(
      "policies_leave_year_check",
      sql`(leave_year_month is null) = (leave_year_day is null)`,
    )
    .addCheckConstraint(
      "policies_default_check",
      sql`country is not null or (leave_year_month is not null and not removed)`,
    )
    .execute();

  // One Default, one Policy per Country, one per Account in a Country.
  await sql`create unique index policies_default_key on policies ((true)) where country is null`.execute(
    db,
  );
  await sql`create unique index policies_country_key on policies (country) where country is not null and account_id is null`.execute(
    db,
  );
  await sql`create unique index policies_account_key on policies (country, account_id) where account_id is not null`.execute(
    db,
  );

  // What one Policy says of one Type: it withdraws it, or sets the whole of
  // its settings: approval in advance; backdating, none, up to
  // `backdating_days` days or unlimited; and whether it counts against an
  // Entitlement, with an Allowance in whole and half days, 0 allowed. The
  // checks keep a set whole. Handing a Type back deletes the row. No
  // version: each edit bumps its Policy's.
  await db.schema
    .createTable("policy_types")
    .addColumn("policy_id", "text", (col) =>
      col.notNull().references("policies.id"),
    )
    .addColumn("type_id", "text", (col) => col.notNull().references("types.id"))
    .addColumn("withdrawn", "boolean", (col) => col.notNull().defaultTo(false))
    .addColumn("approval", "boolean")
    .addColumn("backdating", "text", (col) =>
      col.check(sql`backdating in ('none', 'days', 'unlimited')`),
    )
    .addColumn("backdating_days", "integer", (col) =>
      col.check(sql`backdating_days > 0`),
    )
    .addColumn("counts", "boolean")
    .addColumn("allowance", sql`numeric(4, 1)`, (col) =>
      col.check(sql`allowance >= 0 and allowance * 2 = trunc(allowance * 2)`),
    )
    .addPrimaryKeyConstraint("policy_types_pkey", ["policy_id", "type_id"])
    .addCheckConstraint(
      "policy_types_whole_check",
      sql`
        (withdrawn and approval is null and backdating is null
          and backdating_days is null and counts is null and allowance is null)
        or (not withdrawn and approval is not null and backdating is not null
          and counts is not null
          and (backdating = 'days') = (backdating_days is not null)
          and counts = (allowance is not null))
      `,
    )
    .execute();
  await sql`create index policy_types_type_id_idx on policy_types (type_id)`.execute(
    db,
  );

  // Handing a Type back to the layer above deletes its row: an exception
  // to `time_app` deleting nothing. The role step never revokes it, and
  // runs before the migrations, so the role is there, but not where `npm
  // run db:types` migrates a database of its own, which has no roles.
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'time_app') then
        grant delete on policy_types to time_app;
      end if;
    end $$
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("policy_types").execute();
  await db.schema.dropTable("policies").execute();
  await db.schema.dropTable("types").execute();
  await sql`drop function types_family_fixed()`.execute(db);
}
