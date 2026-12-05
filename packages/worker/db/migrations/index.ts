import type { Migrations } from "@poc/db";

import * as createWorkers from "./2026120500_create_workers.ts";
import * as addWorkerCountry from "./2026120600_add_worker_country.ts";
import * as dropWorkerCountryDefault from "./2026120700_drop_worker_country_default.ts";
import * as addWorkerArchived from "./2026120800_add_worker_archived.ts";
import * as addAccountCopies from "./2026120900_add_account_copies.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026120500_create_workers": createWorkers,
  "2026120600_add_worker_country": addWorkerCountry,
  "2026120700_drop_worker_country_default": dropWorkerCountryDefault,
  "2026120800_add_worker_archived": addWorkerArchived,
  "2026120900_add_account_copies": addAccountCopies,
};
