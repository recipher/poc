import { migratorHandler } from "@poc/db/migrator";
import { drainOutbox } from "@poc/events/server";
import { Resource } from "sst";

import { publisher } from "../app/lib/publisher.server.ts";
import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * `EntitiesMigrator`, invoked on every deploy (ADR 0012). Publishes what the
 * reseed announced to the platform's Bus once it commits (ADR 0044).
 */
export const handler = migratorHandler({
  app: "entities",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.EntitiesCluster,
    database: Resource.EntitiesDatabase,
  }),
  publish: (db) => drainOutbox(db, publisher),
});
