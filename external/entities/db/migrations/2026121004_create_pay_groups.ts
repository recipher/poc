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
  // A Legal Entity's Pay groups: the structure of their Pay dates, never
  // the dates themselves (ADR 0048). Each belongs to one Legal Entity for
  // good. Its Pay date rule is `rule_kind` and the parameters that kind
  // has: `rule_days` for N days before or after the period ends,
  // `rule_weekday` and `rule_weekday_placement` for a weekday, and
  // `rule_day` and `rule_month` for a day of the month.
  await db.schema
    .createTable("pay_groups")
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    .addColumn("legal_entity_id", "text", (col) =>
      col.notNull().references("legal_entities.id"),
    )
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("frequency", "text", (col) => col.notNull())
    .addColumn("period_start", "date")
    .addColumn("rule_kind", "text", (col) => col.notNull())
    .addColumn("rule_days", "integer")
    .addColumn("rule_weekday", "text")
    .addColumn("rule_weekday_placement", "text")
    .addColumn("rule_day", "integer")
    .addColumn("rule_month", "text")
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
      "pay_groups_frequency_check",
      sql`frequency in ('weekly', 'fortnightly', 'four-weekly', 'semi-monthly', 'monthly')`,
    )
    // Only the counted frequencies have a period start, and they need one:
    // Monthly and Semi-monthly periods follow the calendar.
    .addCheckConstraint(
      "pay_groups_period_start_check",
      sql`(frequency in ('weekly', 'fortnightly', 'four-weekly')) = (period_start is not null)`,
    )
    .addCheckConstraint(
      "pay_groups_rule_kind_check",
      sql`rule_kind in ('last-day', 'days-before-end', 'days-after-end', 'weekday', 'day-of-month')`,
    )
    // Each kind has exactly its own parameters.
    .addCheckConstraint(
      "pay_groups_rule_check",
      sql`
        (rule_days is not null) = (rule_kind in ('days-before-end', 'days-after-end'))
        and (rule_weekday is not null) = (rule_kind = 'weekday')
        and (rule_weekday_placement is not null) = (rule_kind = 'weekday')
        and (rule_day is not null) = (rule_kind = 'day-of-month')
        and (rule_month is not null) = (rule_kind = 'day-of-month')`,
    )
    // N runs from 1 to one Pay period's length, so a Pay date always falls
    // in its own period or the next.
    .addCheckConstraint(
      "pay_groups_rule_days_check",
      sql`rule_days between 1 and case frequency
        when 'weekly' then 7
        when 'fortnightly' then 14
        when 'four-weekly' then 28
        when 'semi-monthly' then 15
        when 'monthly' then 31
      end`,
    )
    .addCheckConstraint(
      "pay_groups_rule_weekday_check",
      sql`rule_weekday in ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')`,
    )
    .addCheckConstraint(
      "pay_groups_rule_weekday_placement_check",
      sql`rule_weekday_placement in ('last-of-period', 'first-after-end')`,
    )
    // Past a short month's end, a day means its last day.
    .addCheckConstraint(
      "pay_groups_rule_day_check",
      sql`rule_day between 1 and 31`,
    )
    .addCheckConstraint(
      "pay_groups_rule_month_check",
      sql`rule_month in ('period-month', 'following-month')`,
    )
    // A day of the month is for Monthly Pay groups only.
    .addCheckConstraint(
      "pay_groups_day_of_month_check",
      sql`rule_kind <> 'day-of-month' or frequency = 'monthly'`,
    )
    .execute();

  // A name is unique within its Legal Entity, ignoring case, Archived Pay
  // groups included. It leads with the Legal Entity, so it also finds a
  // Legal Entity's Pay groups.
  await sql`create unique index pay_groups_name_key on pay_groups (legal_entity_id, lower(name))`.execute(
    db,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("pay_groups").execute();
}
