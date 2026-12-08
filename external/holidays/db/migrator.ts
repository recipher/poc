import { migratorHandler } from "@poc/db/migrator";
import { Resource } from "sst";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/** `HolidaysMigrator`, invoked on every deploy (ADR 0012). */
export const handler = migratorHandler({
  app: "holidays",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.HolidaysCluster,
    database: Resource.HolidaysDatabase,
  }),
});
