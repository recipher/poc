import { migratorHandler } from "@poc/db/migrator";
import { Resource } from "sst";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * `ExpensesMigrator`, invoked on every deploy (ADR 0012): migrates Expenses'
 * database, sets `expenses_app`'s password, and off production seeds it.
 */
export const handler = migratorHandler({
  app: "expenses",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.ExpensesCluster,
    database: Resource.ExpensesDatabase,
  }),
});
