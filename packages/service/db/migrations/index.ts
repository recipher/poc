import type { Migrations } from "@poc/db";

import * as createService from "./2026122000_create_service.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026122000_create_service": createService,
};
