import { migratorHandler } from "@poc/db/migrator";
import { Resource } from "sst";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * `TimeMigrator`, invoked on every deploy (ADR 0012): migrates Time's
 * database, sets `time_app`'s password, and off production seeds it. Time
 * has no outbox, so it publishes nothing.
 */
export const handler = migratorHandler({
  app: "time",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.TimeCluster,
    database: Resource.TimeDatabase,
  }),
});
