import { createDb } from "@poc/db";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import type { DB } from "../../db/types.ts";

let db: Kysely<DB> | undefined;

/**
 * Settings' database, as `settings_app`: one pool for the process, made on
 * first use, which connects only when a query needs it.
 */
export function settingsDb(): Kysely<DB> {
  db ??= createDb<DB>(Resource.SettingsDatabase);
  return db;
}
