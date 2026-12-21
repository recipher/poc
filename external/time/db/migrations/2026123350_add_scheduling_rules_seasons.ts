import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Requirement may have a Season (ADR 0099): from a day and month to a
  // day and month, all four parts or none, a Requirement's alone. Each day
  // is a real one in a year that isn't a leap year, so never 29 February,
  // and the Season is shorter than a year: it doesn't end the day before
  // it starts. Expand only (ADR 0012): four columns the server a deploy
  // behind never reads, null in every row it writes.
  await sql`
    alter table policy_type_scheduling_rules
      add column season_from_day smallint,
      add column season_from_month smallint,
      add column season_to_day smallint,
      add column season_to_month smallint,
      add constraint policy_type_scheduling_rules_season_check check (
        case
          when season_from_day is null and season_from_month is null
            and season_to_day is null and season_to_month is null
            then true
          when kind <> 'requirement'
            or season_from_day is null or season_from_month is null
            or season_to_day is null or season_to_month is null
            then false
          when season_from_month not between 1 and 12
            or season_to_month not between 1 and 12
            or season_from_day < 1 or season_to_day < 1
            then false
          when season_from_day > extract(day from
              make_date(2025, season_from_month, 1) + interval '1 month - 1 day')
            or season_to_day > extract(day from
              make_date(2025, season_to_month, 1) + interval '1 month - 1 day')
            then false
          else make_date(2025, season_to_month, season_to_day) + 1
            <> make_date(2025, season_from_month, season_from_day)
            and not (season_to_month = 12 and season_to_day = 31
              and season_from_month = 1 and season_from_day = 1)
        end
      )
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    alter table policy_type_scheduling_rules
      drop constraint policy_type_scheduling_rules_season_check,
      drop column season_from_day,
      drop column season_from_month,
      drop column season_to_day,
      drop column season_to_month
  `.execute(db);
}
