import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { HeldHolidays } from "../lib/floating-holidays.ts";
import { readPatterns } from "./held-patterns.server.ts";
import { workingWeekOf } from "./held-working-weeks.server.ts";

export async function readHeldHolidays(
  db: Kysely<DB>,
  workerIds: readonly string[],
): Promise<Map<string, HeldHolidays>> {
  if (workerIds.length === 0) return new Map();
  const workers = await db
    .selectFrom("workerCopies")
    .select(["id", "country", "region"])
    .where("id", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .execute();
  const countries = [...new Set(workers.map(({ country }) => country))];
  if (countries.length === 0) return new Map();
  const [countryYears, workingWeeks, patterns] = await Promise.all([
    db
      .selectFrom("holidayCountryYears")
      .select(["country", "year", "holidays"])
      .where("country", "=", sql<string>`any(${countries}::text[])`)
      .execute(),
    Promise.all(
      countries.map(
        async (country) => [country, await workingWeekOf(db, country)] as const,
      ),
    ),
    readPatterns(db, workerIds),
  ]);
  const weeks = new Map(workingWeeks);
  return new Map(
    workers.map(({ id, country, region }) => [
      id,
      {
        worker: { country, region },
        countryYears: countryYears.filter((held) => held.country === country),
        workingWeek: weeks.get(country)!,
        patterns: patterns.filter((pattern) => pattern.workerId === id),
      },
    ]),
  );
}
