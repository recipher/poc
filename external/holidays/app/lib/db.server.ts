import { createDb } from "@poc/db";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import type { DB } from "../../db/types.ts";

let db: Kysely<DB> | undefined;

export function holidaysDb(): Kysely<DB> {
  db ??= createDb<DB>(Resource.HolidaysDatabase);
  return db;
}
