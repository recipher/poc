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
  // Expand only (ADR 0012): a new table, which the server a deploy behind
  // never reads. A Pay group's Supplementary cycles (ADR 0089): each a
  // named pattern of its own, its Pay frequency, Period start and Pay
  // date rule held as `pay_groups` holds the Regular cycle's, with the
  // same checks, and its own Milestone set, none following the default of
  // its frequency and the Pay group's kind. Archived, never deleted: the
  // App has no delete grant on it.
  await db.schema
    .createTable("supplementary_cycles")
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    .addColumn("pay_group_id", "text", (col) =>
      col.notNull().references("pay_groups.id"),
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
    .addColumn("milestone_set_id", "text", (col) =>
      col.references("milestone_sets.id"),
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
    .addCheckConstraint(
      "supplementary_cycles_frequency_check",
      sql`frequency in ('weekly', 'fortnightly', 'four-weekly', 'semi-monthly', 'monthly', 'quarterly', 'half-yearly', 'annually')`,
    )
    // Only the counted frequencies have a period start, and they need one:
    // Monthly and Semi-monthly periods follow the calendar.
    .addCheckConstraint(
      "supplementary_cycles_period_start_check",
      sql`(frequency in ('weekly', 'fortnightly', 'four-weekly', 'quarterly', 'half-yearly', 'annually')) = (period_start is not null)`,
    )
    // Periods of whole months count from the 1st of a month.
    .addCheckConstraint(
      "supplementary_cycles_period_start_day_check",
      sql`frequency not in ('quarterly', 'half-yearly', 'annually') or extract(day from period_start) = 1`,
    )
    .addCheckConstraint(
      "supplementary_cycles_rule_kind_check",
      sql`rule_kind in ('last-day', 'days-before-end', 'days-after-end', 'weekday', 'day-of-month')`,
    )
    // Each kind has exactly its own parameters.
    .addCheckConstraint(
      "supplementary_cycles_rule_check",
      sql`
        (rule_days is not null) = (rule_kind in ('days-before-end', 'days-after-end'))
        and (rule_weekday is not null) = (rule_kind = 'weekday')
        and (rule_weekday_placement is not null) = (rule_kind = 'weekday')
        and (rule_day is not null) = (rule_kind = 'day-of-month')
        and (rule_month is not null) = (rule_kind = 'day-of-month')`,
    )
    // N runs from 1 to one Pay period's length, so a Pay date always falls
    // in its own period or the next. Every frequency has a branch: without
    // one the case is null, and the check passes.
    .addCheckConstraint(
      "supplementary_cycles_rule_days_check",
      sql`rule_days between 1 and case frequency
        when 'weekly' then 7
        when 'fortnightly' then 14
        when 'four-weekly' then 28
        when 'semi-monthly' then 15
        when 'monthly' then 31
        when 'quarterly' then 92
        when 'half-yearly' then 184
        when 'annually' then 366
      end`,
    )
    .addCheckConstraint(
      "supplementary_cycles_rule_weekday_check",
      sql`rule_weekday in ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')`,
    )
    .addCheckConstraint(
      "supplementary_cycles_rule_weekday_placement_check",
      sql`rule_weekday_placement in ('last-of-period', 'first-after-end')`,
    )
    // Past a short month's end, a day means its last day.
    .addCheckConstraint(
      "supplementary_cycles_rule_day_check",
      sql`rule_day between 1 and 31`,
    )
    .addCheckConstraint(
      "supplementary_cycles_rule_month_check",
      sql`rule_month in ('period-month', 'following-month')`,
    )
    // A day of the month is in the period's last month or the one after,
    // which a period of whole months has.
    .addCheckConstraint(
      "supplementary_cycles_day_of_month_check",
      sql`rule_kind <> 'day-of-month' or frequency in ('monthly', 'quarterly', 'half-yearly', 'annually')`,
    )
    // What a Schedule's or Generation's composite foreign key names, so
    // its cycle is always one of its own Pay group's.
    .addUniqueConstraint("supplementary_cycles_id_pay_group_id_key", [
      "id",
      "pay_group_id",
    ])
    .execute();

  // A name is unique within its Pay group, ignoring case, Archived cycles
  // included. It leads with the Pay group, so it also finds a Pay group's
  // cycles.
  await sql`create unique index supplementary_cycles_name_key on supplementary_cycles (pay_group_id, lower(name))`.execute(
    db,
  );
  // The cycles that name a Milestone set, for its Used by tab.
  await db.schema
    .createIndex("supplementary_cycles_milestone_set_id_idx")
    .on("supplementary_cycles")
    .column("milestone_set_id")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("supplementary_cycles").execute();
}
