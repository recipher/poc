import { sql, type Kysely } from "kysely";

/** Replaces each table's check of its unit with one that takes `units`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function takeUnits(db: Kysely<any>, units: string) {
  for (const table of ["policy_types", "occasions"]) {
    await db.schema
      .alterTable(table)
      .dropConstraint(`${table}_unit_check`)
      .execute();
    await db.schema
      .alterTable(table)
      .addCheckConstraint(
        `${table}_unit_check`,
        sql`unit in (${sql.raw(units)})`,
      )
      .execute();
  }
}

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type counted per Occasion, and an Occasion, may be in calendar days
  // (ADR 0103): whole amounts, as weeks are, and never pro-rated.
  //
  // Expand only (ADR 0012): what a row in any other unit may hold stays as
  // it was. One in calendar days also says it doesn't count, so an older
  // server reads it safely, and its write over one clears the per-Occasion
  // columns (`policy_types_occasion_replaced`) and sets a unit it knows.
  await takeUnits(db, "'days', 'hours', 'weeks', 'calendarDays'");
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_calendar_days_check",
      sql`unit is distinct from 'calendarDays' or (occasion_gives is not null
        and not pro_rate
        and (occasion_allowance = trunc(occasion_allowance)) is not false)`,
    )
    .execute();
  await db.schema
    .alterTable("occasions")
    .addCheckConstraint(
      "occasions_calendar_days_check",
      sql`unit <> 'calendarDays' or (not pro_rate
        and (allowance = trunc(allowance)) is not false)`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_calendar_days_check")
    .execute();
  await db.schema
    .alterTable("occasions")
    .dropConstraint("occasions_calendar_days_check")
    .execute();
  // The server before has no unit for them: both read in weeks, which
  // count the same days, an Allowance rounded up to whole ones.
  await sql`
    update policy_types
    set unit = 'weeks', occasion_allowance = ceil(occasion_allowance / 7)
    where unit = 'calendarDays'
  `.execute(db);
  await sql`
    update occasions set unit = 'weeks', allowance = ceil(allowance / 7)
    where unit = 'calendarDays'
  `.execute(db);
  await takeUnits(db, "'days', 'hours', 'weeks'");
}
