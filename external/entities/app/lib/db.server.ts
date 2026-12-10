import { createDb } from "@poc/db";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import type { DB } from "../../db/types.ts";

let db: Kysely<DB> | undefined;

/**
 * Entities' database, as `entities_app`: one pool for the process, made on
 * first use, which connects only when a query needs it.
 */
export function entitiesDb(): Kysely<DB> {
  db ??= createDb<DB>(Resource.EntitiesDatabase);
  return db;
}
