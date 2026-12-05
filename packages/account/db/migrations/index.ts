import type { Migrations } from "@poc/db";

import * as createAccounts from "./2026120500_create_accounts.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026120500_create_accounts": createAccounts,
};
