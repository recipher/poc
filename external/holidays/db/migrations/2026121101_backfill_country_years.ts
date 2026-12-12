import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>`, no App code, and
// plain SQL.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Each Country-year that has Holidays, whatever their markers, starts at
  // version 1. None has been announced: `npm run announce` does that once
  // this deploy is in, at these versions.
  await sql`
    insert into country_years (country, year, version)
    select distinct country, year, 1 from holidays
    on conflict (country, year) do nothing
  `.execute(db);
}

// The rows stay: `country_years` goes with its own migration's `down`.
export async function down(): Promise<void> {}
