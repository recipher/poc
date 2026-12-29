import type { Migrations } from "@poc/db";

import * as createHolidays from "./2026120800_create_holidays.ts";
import * as createHolidaysHistory from "./2026120801_create_holidays_history.ts";
import * as createRegions from "./2026120802_create_regions.ts";
import * as createSyncs from "./2026120803_create_syncs.ts";
import * as createCountryYears from "./2026121100_create_country_years.ts";
import * as backfillCountryYears from "./2026121101_backfill_country_years.ts";
import * as createOutbox from "./2026121102_create_outbox.ts";
import * as createWorkingWeeks from "./2026122800_create_working_weeks.ts";
import * as seedWorkingWeeks from "./2026122801_seed_working_weeks.ts";

/**
 * Holidays' migrations, by their timestamp-prefixed names, run in order on
 * every deploy (ADR 0012). Each stays backwards-compatible with the code one
 * deploy behind: expand now, contract in a later deploy. Never edit one
 * that's applied: add another, then `npm run db:types`.
 */
export const migrations: Migrations = {
  "2026120800_create_holidays": createHolidays,
  "2026120801_create_holidays_history": createHolidaysHistory,
  "2026120802_create_regions": createRegions,
  "2026120803_create_syncs": createSyncs,
  "2026121100_create_country_years": createCountryYears,
  "2026121101_backfill_country_years": backfillCountryYears,
  "2026121102_create_outbox": createOutbox,
  "2026122800_create_working_weeks": createWorkingWeeks,
  "2026122801_seed_working_weeks": seedWorkingWeeks,
};
