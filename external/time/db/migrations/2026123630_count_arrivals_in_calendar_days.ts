import { sql, type Kysely } from "kysely";

/** What a row in calendar days was, before: per Occasion, Leave year or Rolling period, in whole ones, or not counted. */
const before = `((occasion_gives is not null or occasion_by_case)
    and not pro_rate
    and (occasion_allowance = trunc(occasion_allowance)) is not false)
  or (counts and pro_rate is not true
    and allowance = trunc(allowance)) is true
  or (rolling_runs is not null and not pro_rate
    and rolling_allowance = trunc(rolling_allowance)) is true
  or (not counts and rolling_runs is null
    and window_opens_weeks is null and occasion_gives is null
    and not occasion_by_case) is true`;

/** One counted per Arrival in them: whole Allowances, or no limit. */
const perArrival = `(window_opens_weeks is not null
  and (arrival_allowance = trunc(arrival_allowance)) is not false
  and (arrival_allowance_several = trunc(arrival_allowance_several)) is not false)`;

/** Replaces `policy_types`' check of a row in calendar days with one that takes `what`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const calendarDaysTake = (db: Kysely<any>, what: string) =>
  sql`
    alter table policy_types
      drop constraint policy_types_calendar_days_check,
      add constraint policy_types_calendar_days_check
        check (unit is distinct from 'calendarDays' or ${sql.raw(what)})
  `.execute(db);

/** Replaces `arrival_types`' check of its unit and amounts with one that takes `units`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const arrivalsTake = (db: Kysely<any>, units: string) =>
  sql`
    alter table arrival_types
      drop constraint arrival_types_unit_check,
      add constraint arrival_types_unit_check check (
        unit in (${sql.raw(units)})
        and case when unit = 'hours'
          then allowance is null and allowance_several is null
            and (allowance_minutes is not null
              or allowance_several_minutes is null)
          else allowance_minutes is null and allowance_several_minutes is null
        end)
  `.execute(db);

/** The tables that keep a setting fixed for good, its Day count with it. */
const tables = ["arrival_types", "occasions"];

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type counted per Arrival, and the setting an Arrival fixes, may be in
  // calendar days (ADR 0119), in whole ones; and an Arrival and an Occasion
  // keep the Day count they were made with: null counts every day, as every
  // one made before, or by the server a deploy behind, does. Expand only
  // (ADR 0012): each check takes all it took before, so no row changes. No
  // check ties a Day count to calendar days: that server, changing an
  // Occasion's Case, leaves it, and it's ignored in any other unit.
  await calendarDaysTake(db, `(${before} or ${perArrival})`);
  await arrivalsTake(db, "'weeks', 'days', 'hours', 'calendarDays'");
  await sql`
    alter table arrival_types
      add constraint arrival_types_calendar_days_check check (
        unit <> 'calendarDays'
        or ((allowance = trunc(allowance)) is not false
          and (allowance_several = trunc(allowance_several)) is not false))
  `.execute(db);
  for (const table of tables) {
    await sql`
      alter table ${sql.table(table)}
        add column day_count text
          constraint ${sql.id(`${table}_day_count_check`)}
          check (day_count in ('exceptHolidays', 'exceptHolidaysAndRestDay')),
        add column rest_day smallint
          constraint ${sql.id(`${table}_rest_day_check`)}
          check (rest_day between 1 and 7),
        add constraint ${sql.id(`${table}_day_count_rest_day_check`)}
          check ((day_count is not distinct from 'exceptHolidaysAndRestDay')
            = (rest_day is not null))
    `.execute(db);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  for (const table of tables) {
    await db.schema
      .alterTable(table)
      .dropColumn("rest_day")
      .dropColumn("day_count")
      .execute();
  }
  // The server before has no unit for an Arrival's: both read in weeks,
  // which count every day too, an Allowance rounded up to whole ones.
  await sql`
    update policy_types
    set unit = 'weeks', arrival_allowance = ceil(arrival_allowance / 7),
      arrival_allowance_several = ceil(arrival_allowance_several / 7)
    where unit = 'calendarDays' and window_opens_weeks is not null
  `.execute(db);
  await sql`
    alter table arrival_types disable trigger arrival_types_insert_only
  `.execute(db);
  await sql`
    update arrival_types
    set unit = 'weeks', allowance = ceil(allowance / 7),
      allowance_several = ceil(allowance_several / 7)
    where unit = 'calendarDays'
  `.execute(db);
  await sql`
    alter table arrival_types enable trigger arrival_types_insert_only
  `.execute(db);
  await sql`
    alter table arrival_types drop constraint arrival_types_calendar_days_check
  `.execute(db);
  await arrivalsTake(db, "'weeks', 'days', 'hours'");
  await calendarDaysTake(db, `(${before})`);
}
