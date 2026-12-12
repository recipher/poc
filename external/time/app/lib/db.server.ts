import { createDb } from "@poc/db";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import type { DB } from "../../db/types.ts";

let db: Kysely<DB> | undefined;

/**
 * Time's database, as `time_app`: one pool for the process, made on first
 * use, which connects only when a query needs it.
 */
export function timeDb(): Kysely<DB> {
  db ??= createDb<DB>(Resource.TimeDatabase);
  return db;
}
