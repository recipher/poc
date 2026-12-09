import { migratorHandler } from "@poc/db/migrator";
import { drainOutbox } from "@poc/events/server";
import { drainTupleOutbox } from "@poc/fga/server";
import { Resource } from "sst";

import { workerTuples } from "../app/data/worker-tuples.server.ts";
import { workerWriter } from "../app/lib/fga-writer.server.ts";
import { workerPublisher } from "../app/lib/publisher.server.ts";
import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * `WorkerMigrator`, invoked on every deploy (ADR 0012). Publishes what the
 * reseed announced to the linked Bus once it commits, then writes what the
 * tuple outbox holds (the backfill's, the seed's) to the linked FGA store
 * (ADR 0034).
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
  drain: (db) => drainTupleOutbox(db, workerWriter, workerTuples),
});
