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
  // A Milestone set: the ordered Milestones of one Pay period, for one Pay
  // frequency, Internal or External, and never moving between them. Its
  // Milestones are in its versions, below. `version` is the row's, for its
  // History, not a Milestone set version.
  await db.schema
    .createTable("milestone_sets")
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("frequency", "text", (col) => col.notNull())
    .addColumn("kind", "text", (col) => col.notNull())
    .addColumn("is_default", "boolean", (col) => col.notNull().defaultTo(false))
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
    .addCheckConstraint(
      "milestone_sets_frequency_check",
      sql`frequency in ('weekly', 'fortnightly', 'four-weekly', 'semi-monthly', 'monthly')`,
    )
    .addCheckConstraint(
      "milestone_sets_kind_check",
      sql`kind in ('internal', 'external')`,
    )
    // A frequency and kind never lose their default to an Archive.
    .addCheckConstraint(
      "milestone_sets_default_check",
      sql`not (is_default and archived)`,
    )
    .execute();

  // A name is unique within its Pay frequency and kind, ignoring case,
  // Archived sets included.
  await sql`create unique index milestone_sets_name_key on milestone_sets (frequency, kind, lower(name))`.execute(
    db,
  );
  // One default for each Pay frequency and kind.
  await sql`create unique index milestone_sets_default_key on milestone_sets (frequency, kind) where is_default`.execute(
    db,
  );

  // A Milestone set version: one unchanging state of a set's Milestones,
  // numbered from 1 within it (ADR 0052), and the version it was reverted
  // from, if it was.
  await db.schema
    .createTable("milestone_set_versions")
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    .addColumn("milestone_set_id", "text", (col) =>
      col.notNull().references("milestone_sets.id"),
    )
    .addColumn("number", "integer", (col) => col.notNull())
    .addColumn("made_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("made_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("made_by")),
    )
    .addColumn("reverted_from", "integer")
    .addCheckConstraint("milestone_set_versions_number_check", sql`number >= 1`)
    .addCheckConstraint(
      "milestone_set_versions_reverted_from_check",
      sql`reverted_from between 1 and number - 1`,
    )
    .addUniqueConstraint("milestone_set_versions_number_key", [
      "milestone_set_id",
      "number",
    ])
    .execute();

  // A version's Milestones, in order by `position`: those before the Pay
  // date, the Pay date, then those after. Each stores its gap, in calendar
  // days, to its neighbour on the Pay date's side, and its side (ADR 0051).
  // Its Parties are the three booleans.
  await db.schema
    .createTable("milestones")
    .addColumn("version_id", "text", (col) =>
      col.notNull().references("milestone_set_versions.id"),
    )
    .addColumn("position", "integer", (col) => col.notNull())
    .addColumn("side", "text", (col) => col.notNull())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("days", "integer", (col) => col.notNull())
    .addColumn("role", "text")
    .addColumn("legal_entity", "boolean", (col) => col.notNull())
    .addColumn("account", "boolean", (col) => col.notNull())
    .addColumn("payroll_provider", "boolean", (col) => col.notNull())
    .addPrimaryKeyConstraint("milestones_pkey", ["version_id", "position"])
    .addCheckConstraint(
      "milestones_side_check",
      sql`side in ('before', 'pay-date', 'after')`,
    )
    // From 0 to the longest Pay period's length: the App holds each set to
    // its own Pay frequency's.
    .addCheckConstraint("milestones_days_check", sql`days between 0 and 31`)
    .addCheckConstraint(
      "milestones_parties_check",
      sql`legal_entity or account or payroll_provider`,
    )
    // The Pay date is the anchor: no gap, no role, its Legal Entity alone.
    .addCheckConstraint(
      "milestones_pay_date_check",
      sql`side <> 'pay-date' or (days = 0 and role is null and legal_entity and not account and not payroll_provider)`,
    )
    .execute();

  // Names and roles are unique within a version, names ignoring case, and
  // every version has one Pay date.
  await sql`create unique index milestones_name_key on milestones (version_id, lower(name))`.execute(
    db,
  );
  await sql`create unique index milestones_role_key on milestones (version_id, role)`.execute(
    db,
  );
  await sql`create unique index milestones_pay_date_key on milestones (version_id) where side = 'pay-date'`.execute(
    db,
  );

  // Versions and their Milestones never change (ADR 0052). The role step
  // grants the App's role update on every table on every deploy, so a
  // trigger refuses an update or delete by anyone but the tables' owner,
  // whose migrations may still need to.
  await sql`
    create function never_change() returns trigger language plpgsql as $$
    begin
      if current_user <> (
        select tableowner from pg_tables
        where schemaname = tg_table_schema and tablename = tg_table_name
      ) then
        raise exception 'permission denied: % never change', tg_table_name
          using errcode = 'insufficient_privilege';
      end if;
      return case tg_op when 'DELETE' then old else new end;
    end
    $$
  `.execute(db);
  for (const table of ["milestone_set_versions", "milestones"]) {
    await sql`
      create trigger ${sql.id(`${table}_never_change`)}
      before update or delete on ${sql.id(table)}
      for each row execute function never_change()
    `.execute(db);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("milestones").execute();
  await db.schema.dropTable("milestone_set_versions").execute();
  await db.schema.dropTable("milestone_sets").execute();
  await sql`drop function never_change()`.execute(db);
}
