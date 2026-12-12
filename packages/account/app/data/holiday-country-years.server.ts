// Account's Copy of Holidays, one row per Country-year, kept as Entities'
// is (ADRs 0055, 0063): what `receive` applies Holidays' snapshot Events to,
// for an Account's Holidays tab.
import type { CountryYearSnapshotDetail } from "@poc/events";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/** A Country-year as the Copy holds it: a snapshot without its Event's id. */
export type HeldCountryYear = Omit<CountryYearSnapshotDetail, "id">;

/**
 * Applies `countryYear` to the Copy with one upsert, replacing it whole only
 * when the incoming `version` is higher than the one held, so a duplicate
 * or a late older snapshot changes nothing. An empty list of Holidays is
 * held like any other. It never deletes.
 */
export async function applyCountryYear(
  db: Kysely<DB>,
  { country, year, version, holidays }: HeldCountryYear,
): Promise<void> {
  await db
    .insertInto("holidayCountryYears")
    .values({ country, year, version, holidays: JSON.stringify(holidays) })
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
