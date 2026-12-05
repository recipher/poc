import type { Migrations } from "@poc/db";

import * as createAccounts from "./2026120500_create_accounts.ts";
import * as addAccountCountry from "./2026120600_add_account_country.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026120500_create_accounts": createAccounts,
  "2026120600_add_account_country": addAccountCountry,
};
