// Time's side of receiving Holidays' Events: each Country-year snapshot
// (ADR 0055) replaces Time's Copy of that Country-year, ready for a later
// Leave effort to work out working days. `receive` (`receive.server.ts`)
// hands it Holidays' Events.
import type { CountryYearSnapshotEvent } from "@poc/events";
import { applyCountryYear } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Applies a `Holidays changed` or `Holidays announced` snapshot to
 * `holiday_country_years` with `applyCountryYear`: a higher `version`
 * replaces the Country-year whole, so a duplicate or a late, older
 * snapshot changes nothing, and none is ever deleted. `Sync finished`
 * never reaches it: `subscriberHandler` acknowledges it. It clears no
 * cached list: who may see a Worker doesn't hang on Holidays.
 */
export async function receiveHolidays(
  db: Kysely<DB>,
  event: CountryYearSnapshotEvent,
): Promise<void> {
  const { country, year, version, holidays } = event.detail;
  await applyCountryYear(db, "holidayCountryYears", {
    country,
    year,
    version,
    holidays,
  });
}
