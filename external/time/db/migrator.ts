import { migratorHandler } from "@poc/db/migrator";
import { drainOutbox } from "@poc/events/server";
import { Resource } from "sst";

import { publisher } from "../app/lib/publisher.server.ts";
import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * `TimeMigrator`, invoked on every deploy (ADR 0012): migrates Time's
 * database, sets `time_app`'s password, and off production seeds it,
 * then publishes what's in the outbox to the platform's Bus (ADR 0044),
 * whatever the seed announced included: what it can't, the sweep will.
 */
export const handler = migratorHandler({
  app: "time",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.TimeCluster,
    database: Resource.TimeDatabase,
  }),
  publish: (db) => drainOutbox(db, publisher),
});
