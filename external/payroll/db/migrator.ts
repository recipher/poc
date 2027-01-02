import { migratorHandler } from "@poc/db/migrator";
import { Resource } from "sst";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * `PayrollMigrator`, invoked on every deploy (ADR 0012): migrates Payroll's
 * database, sets `payroll_app`'s password, and off production seeds it.
 */
export const handler = migratorHandler({
  app: "payroll",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.PayrollCluster,
    database: Resource.PayrollDatabase,
  }),
});
