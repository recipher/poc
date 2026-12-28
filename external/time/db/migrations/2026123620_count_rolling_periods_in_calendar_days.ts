import { sql, type Kysely } from "kysely";

/** What a row in calendar days was, before: counted per Occasion, or per Leave year, in whole ones. */
const before = `((occasion_gives is not null or occasion_by_case)
    and not pro_rate
    and (occasion_allowance = trunc(occasion_allowance)) is not false)
  or (counts and pro_rate is not true
    and allowance = trunc(allowance)) is true`;

/** One counted per Rolling period in them: a whole Allowance, never pro-rated. */
const perRollingPeriod = `(rolling_runs is not null and not pro_rate
  and rolling_allowance = trunc(rolling_allowance)) is true`;

/** One that doesn't count, any way. */
const uncounted = `(not counts and rolling_runs is null
  and window_opens_weeks is null and occasion_gives is null
  and not occasion_by_case) is true`;

/** Replaces `policy_types`' check of a row in calendar days with one that takes `what`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const calendarDaysTake = (db: Kysely<any>, what: string) =>
  sql`
    alter table policy_types
      drop constraint policy_types_calendar_days_check,
      add constraint policy_types_calendar_days_check
        check (unit is distinct from 'calendarDays' or ${sql.raw(what)})
  `.execute(db);

/** Replaces `policy_types`' check of a Rolling period, its Allowance in days for `inDays`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rollingTakes = (db: Kysely<any>, inDays: string) =>
  sql`
    alter table policy_types
      drop constraint policy_types_rolling_check,
      add constraint policy_types_rolling_check check (
        (rolling_runs is null and rolling_length is null
          and rolling_length_unit is null and rolling_allowance is null
          and rolling_allowance_minutes is null)
        or (rolling_runs is not null and not withdrawn and not counts
          and window_opens_weeks is null and occasion_gives is null
          and pro_rate is not null
          and rolling_length is not null and rolling_length_unit is not null
          and rolling_length <= case when rolling_length_unit = 'months'
            then 12 else 52 end
          and (rolling_allowance is null)
            <> (rolling_allowance_minutes is null)
          and case when unit = 'hours' then rolling_allowance is null
            when unit in (${sql.raw(inDays)}) then rolling_allowance_minutes is null
            else unit is null end))
  `.execute(db);

/** Replaces the check of an Adjustment's unit and amount with one that takes `what`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const adjustmentsTake = (db: Kysely<any>, what: string) =>
  sql`
    alter table rolling_adjustments
      drop constraint rolling_adjustments_unit_amount_check,
      add constraint rolling_adjustments_unit_amount_check
        check (${sql.raw(what)})
  `.execute(db);

const inDaysOrHours = `(unit = 'days' and amount is not null and amount_minutes is null)
  or (unit = 'hours' and amount is null and amount_minutes is not null)`;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type counted per Rolling period, or not counted, may be in calendar
  // days (ADR 0119), and so an Adjustment to a Rolling period, in whole
  // ones. Expand only (ADR 0012): each check takes all it took before, so no
  // row changes. The server a deploy behind reads such a Type as in Working
  // days, and its write over one sets a unit it knows.
  await calendarDaysTake(
    db,
    `(${before} or ${perRollingPeriod} or ${uncounted})`,
  );
  await rollingTakes(db, "'days', 'calendarDays'");
  await adjustmentsTake(
    db,
    `${inDaysOrHours}
      or (unit = 'calendarDays' and amount is not null
        and amount = trunc(amount) and amount_minutes is null)`,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // The server before has only Working days for them: five a week, rounded
  // up to a half day.
  await sql`
    update policy_types
    set unit = 'days', rolling_allowance = ceil(rolling_allowance * 10 / 7) / 2
    where unit = 'calendarDays' and (${sql.raw(perRollingPeriod)} or ${sql.raw(uncounted)})
  `.execute(db);
  await sql`
    alter table rolling_adjustments disable trigger rolling_adjustments_insert_only
  `.execute(db);
  await sql`
    update rolling_adjustments
    set unit = 'days', amount = ceil(amount * 10 / 7) / 2
    where unit = 'calendarDays'
  `.execute(db);
  await sql`
    alter table rolling_adjustments enable trigger rolling_adjustments_insert_only
  `.execute(db);
  await adjustmentsTake(db, inDaysOrHours);
  await rollingTakes(db, "'days'");
  await calendarDaysTake(db, `(${before})`);
}
