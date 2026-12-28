import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // An Adjustment may be made in calendar days (ADR 0119), a whole number of
  // them. Expand only (ADR 0012): the unit's check takes all it took
  // before, and the new one says nothing of any row there is.
  await sql`
    alter table adjustments
      drop constraint adjustments_unit_check,
      add constraint adjustments_unit_check
        check (unit in ('days', 'hours', 'calendarDays')),
      add constraint adjustments_calendar_days_check
        check (unit <> 'calendarDays' or days = trunc(days))
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // The server before has only Working days for them, at five a week,
  // rounded up to a half day, which is never 0. They're insert-only by
  // trigger, so it's lifted for this alone.
  await sql`
    alter table adjustments disable trigger adjustments_insert_only
  `.execute(db);
  await sql`
    update adjustments
    set unit = 'days', days = ceil(days * 10 / 7) / 2
    where unit = 'calendarDays'
  `.execute(db);
  await sql`
    alter table adjustments
      enable trigger adjustments_insert_only,
      drop constraint adjustments_calendar_days_check,
      drop constraint adjustments_unit_check,
      add constraint adjustments_unit_check check (unit in ('days', 'hours'))
  `.execute(db);
}
