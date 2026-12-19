import { sql, type Kysely, type RawBuilder } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.

/** Each check this replaces, as it was and as it becomes. */
const checks: {
  table: string;
  name: string;
  before: RawBuilder<unknown>;
  after: RawBuilder<unknown>;
}[] = [
  {
    table: "pay_groups",
    name: "pay_groups_frequency_check",
    before: sql`frequency in ('weekly', 'fortnightly', 'four-weekly', 'semi-monthly', 'monthly')`,
    after: sql`frequency in ('weekly', 'fortnightly', 'four-weekly', 'semi-monthly', 'monthly', 'quarterly', 'half-yearly', 'annually')`,
  },
  // Only the counted frequencies have a period start, and they need one:
  // Monthly and Semi-monthly periods follow the calendar.
  {
    table: "pay_groups",
    name: "pay_groups_period_start_check",
    before: sql`(frequency in ('weekly', 'fortnightly', 'four-weekly')) = (period_start is not null)`,
    after: sql`(frequency in ('weekly', 'fortnightly', 'four-weekly', 'quarterly', 'half-yearly', 'annually')) = (period_start is not null)`,
  },
  // N runs from 1 to one Pay period's length, so a Pay date always falls
  // in its own period or the next. Without a branch for a frequency the
  // case is null, and the check passes.
  {
    table: "pay_groups",
    name: "pay_groups_rule_days_check",
    before: sql`rule_days between 1 and case frequency
        when 'weekly' then 7
        when 'fortnightly' then 14
        when 'four-weekly' then 28
        when 'semi-monthly' then 15
        when 'monthly' then 31
      end`,
    after: sql`rule_days between 1 and case frequency
        when 'weekly' then 7
        when 'fortnightly' then 14
        when 'four-weekly' then 28
        when 'semi-monthly' then 15
        when 'monthly' then 31
        when 'quarterly' then 92
        when 'half-yearly' then 184
        when 'annually' then 366
      end`,
  },
  // A day of the month is in the period's last month or the one after,
  // which a period of whole months has.
  {
    table: "pay_groups",
    name: "pay_groups_day_of_month_check",
    before: sql`rule_kind <> 'day-of-month' or frequency = 'monthly'`,
    after: sql`rule_kind <> 'day-of-month' or frequency in ('monthly', 'quarterly', 'half-yearly', 'annually')`,
  },
  {
    table: "milestone_sets",
    name: "milestone_sets_frequency_check",
    before: sql`frequency in ('weekly', 'fortnightly', 'four-weekly', 'semi-monthly', 'monthly')`,
    after: sql`frequency in ('weekly', 'fortnightly', 'four-weekly', 'semi-monthly', 'monthly', 'quarterly', 'half-yearly', 'annually')`,
  },
  // From 0 to the longest Pay period's length, an Annual one's: the App
  // holds each set to its own Pay frequency's.
  {
    table: "milestones",
    name: "milestones_days_check",
    before: sql`days between 0 and 31`,
    after: sql`days between 0 and 366`,
  },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): Quarterly, Half-yearly and Annually join the
  // five Pay frequencies (ADR 0090). Every row a deploy behind writes still
  // passes, as each check only widens.
  for (const { table, name, after } of checks) {
    await replaceCheck(db, table, name, after);
  }
  // Their Pay periods count in whole months from a Period start on the
  // 1st of a month.
  await db.schema
    .alterTable("pay_groups")
    .addCheckConstraint(
      "pay_groups_period_start_day_check",
      sql`frequency not in ('quarterly', 'half-yearly', 'annually') or extract(day from period_start) = 1`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("pay_groups")
    .dropConstraint("pay_groups_period_start_day_check")
    .execute();
  for (const { table, name, before } of checks) {
    await replaceCheck(db, table, name, before);
  }
}

/** Replaces `table`'s check `name` with one holding `condition`. */
async function replaceCheck(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: Kysely<any>,
  table: string,
  name: string,
  condition: RawBuilder<unknown>,
) {
  await db.schema.alterTable(table).dropConstraint(name).execute();
  await db.schema
    .alterTable(table)
    .addCheckConstraint(name, condition)
    .execute();
}
