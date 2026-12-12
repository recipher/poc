import type { LocalApp } from "@poc/db/local";
import { localWriter } from "@poc/fga/local";
import { drainTupleOutbox } from "@poc/fga/server";
import { fileURLToPath } from "node:url";

import { accountTuples } from "../app/data/account-tuples.server.ts";
import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * Account's database, for the `db:*` scripts and the test harness.
 * `db:migrate`, `db:seed` and e2e's rebuild drain its tuple outbox to the
 * local OpenFGA at once: `account_e2e` to the `e2e` store, any other to
 * `dev`. The test harness's templates never drain.
 */
export const account: LocalApp = {
  app: "account",
  migrations,
  seed,
  drain: (db, database) =>
    drainTupleOutbox(
      db,
      localWriter(database.endsWith("_e2e") ? "e2e" : "dev"),
      accountTuples,
    ),
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {
      "accounts.country": "Country",
      "accounts.plan": "Plan",
      "accounts.status": "AccountStatus",
      "accounts.created_by": "Author",
      "accounts.updated_by": "Author",
      "notes.author": "Author",
      "account_closures.created_by": "Author",
      "account_worked_holidays.created_by": "Author",
      "account_members.roles": "AccountRole[]",
      "holiday_country_years.holidays":
        "ColumnType<SnapshotHoliday[], string, string>",
    },
    imports: {
      AccountRole: "./values.ts#AccountRole",
      AccountStatus: "./values.ts#AccountStatus",
      Author: "@poc/db#Author",
      Country: "@poc/ui/lib/countries#Country",
      Plan: "./values.ts#Plan",
      SnapshotHoliday: "@poc/events#SnapshotHoliday",
    },
  },
};
