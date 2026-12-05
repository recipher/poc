import { createDb } from "@poc/db";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import type { DB } from "../../db/types.ts";

let db: Kysely<DB> | undefined;

/**
 * Account's database, as `account_app`: one pool for the process, made on
 * first use, which connects only when a query needs it.
 */
export function accountDb(): Kysely<DB> {
  if (!db) {
    const { host, port, database, user, password, ssl } =
      Resource.AccountDatabase;
    db = createDb<DB>(
      { host, port, database, user, password, ssl },
      { max: 3 },
    );
  }
  return db;
}
