import { type Kysely, sql } from "kysely";
import { expect } from "vitest";

import type { DB } from "../../db/types.ts";

/** Waits until `count` of the database's transactions wait for a lock, as `db` sees it. */
export const waitingForLocks = (db: Kysely<DB>, count: number) =>
  expect
    .poll(async () => {
      const { rows } = await sql`
        select distinct pid from pg_locks
        where not granted and pid in
          (select pid from pg_stat_activity where datname = current_database())
      `.execute(db);
      return rows.length;
    })
    .toBe(count);
