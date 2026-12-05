import type { Migrations } from "@poc/db";

import * as createWorkers from "./2026120500_create_workers.ts";
import * as addWorkerCountry from "./2026120600_add_worker_country.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026120500_create_workers": createWorkers,
  "2026120600_add_worker_country": addWorkerCountry,
};
