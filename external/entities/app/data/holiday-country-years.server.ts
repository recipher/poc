// Entities' Copy of Holidays, one row per Country-year (ADR 0055): what
// `receive` applies Holidays' snapshot Events to, and the seed fills at
// version 0.
import type { CountryYearSnapshotDetail } from "@poc/events";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

export type HeldCountryYear = Omit<CountryYearSnapshotDetail, "id">;

export async function applyCountryYears(
  db: Kysely<DB>,
  countryYears: readonly HeldCountryYear[],
): Promise<void> {
  if (countryYears.length === 0) return;
  await db
    .insertInto("holidayCountryYears")
    .values(
      countryYears.map(({ country, year, version, holidays }) => ({
        country,
        year,
        version,
        holidays: JSON.stringify(holidays),
      })),
    )
    .onConflict((oc) =>
      oc
        .columns(["country", "year"])
        .doUpdateSet((eb) => ({
          version: eb.ref("excluded.version"),
          holidays: eb.ref("excluded.holidays"),
        }))
        .where(sql<boolean>`holiday_country_years.version < excluded.version`),
    )
    .execute();
}
