import { migratorHandler } from "@poc/db/migrator";
import { Resource } from "sst";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * `TrackMigrator`, invoked on every deploy (ADR 0012): migrates Track's
 * database, sets `track_app`'s password, and off production seeds it.
 */
export const handler = migratorHandler({
  app: "track",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.TrackCluster,
    database: Resource.TrackDatabase,
  }),
});
