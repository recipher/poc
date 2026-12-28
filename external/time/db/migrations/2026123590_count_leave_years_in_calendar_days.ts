import { sql, type Kysely } from "kysely";

/** What a row in calendar days was, before: counted per Occasion, in whole ones. */
const perOccasion = `(occasion_gives is not null or occasion_by_case)
  and not pro_rate
  and (occasion_allowance = trunc(occasion_allowance)) is not false`;

/** One counted per Leave year in them: a whole Allowance, never pro-rated. */
const perLeaveYear = `(counts and pro_rate is not true
  and allowance = trunc(allowance)) is true`;

/** Replaces `policy_types`' check of a row in calendar days with one that takes `what`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const calendarDaysTake = (db: Kysely<any>, what: string) =>
  sql`
    alter table policy_types
      drop constraint policy_types_calendar_days_check,
      add constraint policy_types_calendar_days_check
        check (unit is distinct from 'calendarDays' or ${sql.raw(what)})
  `.execute(db);

/** The Carry-over tables, each of whose rows says its unit. */
const carryOverTables = [
  "carry_overs",
  "carry_over_tier_parts",
  "carry_over_protected_days",
];

/** Replaces each Carry-over table's check of its unit with one that takes `units`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function carryOversTake(db: Kysely<any>, units: string) {
  for (const table of carryOverTables) {
    await sql`
      alter table ${sql.table(table)}
        drop constraint ${sql.id(`${table}_unit_check`)},
        add constraint ${sql.id(`${table}_unit_check`)}
          check (unit in (${sql.raw(units)}))
    `.execute(db);
  }
}

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type counted per Leave year may be in calendar days (ADR 0119), and
  // so may the Carry-over fixed when such a year ends, though it carries
  // nothing yet. Expand only (ADR 0012): each check takes all it took
  // before, so no row changes. The server a deploy behind reads such a
  // Type as in Working days, and its write over one sets a unit it knows.
  await calendarDaysTake(db, `((${perOccasion}) or ${perLeaveYear})`);
  await carryOversTake(db, "'days', 'hours', 'calendarDays'");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // The server before has only Working days for them: an Allowance at five
  // a week, rounded up to a half day. A Carry-over keeps its figures.
  await sql`
    update policy_types
    set unit = 'days', allowance = ceil(allowance * 10 / 7) / 2
    where unit = 'calendarDays' and counts
  `.execute(db);
  for (const table of carryOverTables) {
    await sql`
      update ${sql.table(table)} set unit = 'days' where unit = 'calendarDays'
    `.execute(db);
  }
  await carryOversTake(db, "'days', 'hours'");
  await calendarDaysTake(db, `(${perOccasion})`);
}
