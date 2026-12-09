import { migratorHandler } from "@poc/db/migrator";
import { drainOutbox } from "@poc/events/server";
import { drainTupleOutbox } from "@poc/fga/server";
import { Resource } from "sst";

import { accountTuples } from "../app/data/account-tuples.server.ts";
import { accountWriter } from "../app/lib/fga-writer.server.ts";
import { accountPublisher } from "../app/lib/publisher.server.ts";
import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * `AccountMigrator`, invoked on every deploy (ADR 0012). Publishes what the
 * reseed announced to the linked Bus once it commits, then writes what the
 * tuple outbox holds (the backfill's, the seed's) to the linked FGA store
 * (ADR 0034).
 */
export const handler = migratorHandler({
  app: "account",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.AccountCluster,
    database: Resource.AccountDatabase,
  }),
  publish: (db) => drainOutbox(db, accountPublisher),
  drain: (db) => drainTupleOutbox(db, accountWriter, accountTuples),
});
