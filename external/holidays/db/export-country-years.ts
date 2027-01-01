import type { CountryYearSnapshotDetail } from "@poc/events";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";

import { snapshotOf } from "../app/data/country-years.server.ts";
import type { DB } from "./types.ts";

/** A Country-year as Entities' and Time's seeds hold it. */
export type ExportedCountryYear = Pick<
  CountryYearSnapshotDetail,
  "country" | "year" | "holidays"
>;

/**
 * Each of `countries`' Country-years in `from` to `to`, by Country then
 * year, its Holidays as a snapshot carries them (ADR 0055). Throws, naming
 * them, when any holds nothing HolidayAPI still lists: an Added Holiday
 * alone doesn't make a year Synced, nor do Dropped ones.
 */
export async function exportCountryYears(
  db: Kysely<DB>,
  {
    countries,
    from,
    to,
  }: { countries: readonly Country[]; from: number; to: number },
): Promise<ExportedCountryYear[]> {
  const synced = new Set(
    (
      await db
        .selectFrom("holidays")
        .select(["country", "year"])
        .distinct()
        .where("uuid", "is not", null)
        .where("dropped", "=", false)
        .where("country", "in", countries)
        .execute()
    ).map(({ country, year }) => `${country} ${year}`),
  );
  const wanted = countries.flatMap((country) =>
    Array.from({ length: to - from + 1 }, (_, i) => ({
      country,
      year: from + i,
    })),
  );
  const missing = wanted
    .map(({ country, year }) => `${country} ${year}`)
    .filter((countryYear) => !synced.has(countryYear));
  if (missing.length > 0) {
    throw new Error(`Not Synced: ${missing.join(", ")}.`);
  }

  const exported: ExportedCountryYear[] = [];
  for (const { country, year } of wanted) {
    const { holidays } = await snapshotOf(db, country, year, 0);
    exported.push({ country, year, holidays });
  }
  return exported;
}
