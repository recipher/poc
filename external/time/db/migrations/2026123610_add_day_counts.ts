import { sql, type Kysely } from "kysely";

/** The tables that say which days a Type in calendar days counts. */
const tables = ["policy_types", "carry_overs"];

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type's Day count (ADR 0119), and the one a Carry-over's year closed by
  // (ADR 0073): null counts every day, as calendar days did before there was
  // one, so existing rows, and inserts by the server a deploy behind, keep
  // that (ADR 0012). No check ties it to calendar days: that server, writing
  // over a row, leaves these columns as they were, and they're ignored in any
  // other unit.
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
