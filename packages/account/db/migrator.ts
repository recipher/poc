import { migratorHandler } from "@poc/db/migrator";
import { drainOutbox, eventBridgePublisher } from "@poc/events/server";
import { Resource } from "sst";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

const publisher = eventBridgePublisher(() => Resource.Bus.name);

/**
 * `AccountMigrator`, invoked on every deploy (ADR 0012). Publishes what the
 * reseed announced to the linked Bus once it commits.
 */
export const handler = migratorHandler({
  app: "account",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.AccountCluster,
    database: Resource.AccountDatabase,
  }),
  publish: (db) => drainOutbox(db, publisher),
});
