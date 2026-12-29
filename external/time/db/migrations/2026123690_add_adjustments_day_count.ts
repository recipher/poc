import { sql, type Kysely } from "kysely";

/** The tables whose amounts may be in calendar days. */
const tables = ["adjustments", "rolling_adjustments"];

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Day count an Adjustment in calendar days was made by (ADR 0119), so
  // that it converts by six days a week where that left the rest day out: null
  // counts every day, which all there are read as, and those the server a
  // deploy behind inserts (ADR 0012). Adding a column fires no insert-only
  // trigger.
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
}
