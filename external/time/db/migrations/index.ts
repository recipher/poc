import type { Migrations } from "@poc/db";
import * as createWorkerCopies from "./2026121300_create_worker_copies.ts";
import * as createAccountCopies from "./2026121301_create_account_copies.ts";
import * as createListCache from "./2026121302_create_list_cache.ts";
import * as createLegalEntityAndPayGroupCopies from "./2026121303_create_legal_entity_and_pay_group_copies.ts";
import * as createHolidayCountryYears from "./2026121304_create_holiday_country_years.ts";
import * as indexWorkerCopiesByEmail from "./2026121310_index_worker_copies_by_email.ts";

/** Time's migrations, by name, in the order they run. */
export const migrations: Migrations = {
  "2026121300_create_worker_copies": createWorkerCopies,
  "2026121301_create_account_copies": createAccountCopies,
  "2026121302_create_list_cache": createListCache,
  "2026121303_create_legal_entity_and_pay_group_copies":
    createLegalEntityAndPayGroupCopies,
  "2026121304_create_holiday_country_years": createHolidayCountryYears,
  "2026121310_index_worker_copies_by_email": indexWorkerCopiesByEmail,
};
