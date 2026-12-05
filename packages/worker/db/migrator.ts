import { migratorHandler } from "@poc/db/migrator";
import { drainOutbox } from "@poc/events/server";
import { Resource } from "sst";

import { workerPublisher } from "../app/lib/publisher.server.ts";
import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * `WorkerMigrator`, invoked on every deploy (ADR 0012). Publishes what the
 * reseed announced to the linked Bus once it commits.
 */
export const handler = migratorHandler({
  app: "worker",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.WorkerCluster,
    database: Resource.WorkerDatabase,
  }),
  publish: (db) => drainOutbox(db, workerPublisher),
});
