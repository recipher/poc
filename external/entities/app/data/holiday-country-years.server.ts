// Entities' Copy of Holidays, one row per Country-year (ADR 0055): what
// `receive` applies Holidays' snapshot Events to, and the seed fills at
// version 0.
import type { CountryYearSnapshotDetail } from "@poc/events";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/** A Country-year as the Copy holds it: a snapshot without its Event's id. */
export type HeldCountryYear = Omit<CountryYearSnapshotDetail, "id">;

/**
 * Applies each of `countryYears` to the Copy with one upsert, replacing a
 * Country-year whole only when the incoming `version` is higher than the
 * one held, so a duplicate, a late older snapshot or a reseed changes
 * nothing. An empty list of Holidays is held like any other. It never
 * deletes.
 */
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
