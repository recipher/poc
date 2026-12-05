import type { Migrations } from "@poc/db";

import * as createWorkers from "./2026120500_create_workers.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026120500_create_workers": createWorkers,
};
