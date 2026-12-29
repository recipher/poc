import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // What a Worker's Time off of a Type counted in, up to and on `last_day`,
  // when the Type came into or out of calendar days or changed its Day count
  // (ADR 0119): an ended Leave year keeps what it counted in, and only a
  // Carry-over held that until now. From the day after the row before, if
  // any. The server a deploy behind neither reads nor writes it, and counts
  // those years as it did (ADR 0012).
  //
  // `worker_id` has no foreign key, as `carry_overs`.
  await sql`
    create table counted_until (
      worker_id text not null,
      type_id text not null references types (id),
      last_day date not null,
      unit text not null
        check (unit in ('days', 'hours', 'calendarDays')),
      day_count text
        check (day_count in ('exceptHolidays', 'exceptHolidaysAndRestDay')),
      rest_day smallint check (rest_day between 1 and 7),
      constraint counted_until_pkey primary key (worker_id, type_id, last_day),
      constraint counted_until_day_count_rest_day_check
        check ((day_count is not distinct from 'exceptHolidaysAndRestDay')
          = (rest_day is not null))
    )
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("counted_until").execute();
}
