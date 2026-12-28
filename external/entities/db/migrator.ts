import { migratorHandler } from "@poc/db/migrator";
import { drainOutbox } from "@poc/events/server";
import { drainTupleOutbox } from "@poc/fga/server";
import { Resource } from "sst";

import { entitiesTuples } from "../app/data/entities-tuples.server.ts";
import { entitiesWriter } from "../app/lib/fga-writer.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";
import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * `EntitiesMigrator`, invoked on every deploy (ADR 0012). Publishes what the
 * reseed announced to the platform's Bus once it commits (ADR 0044), then
 * writes what the migrations and seed left in the tuple outbox to FGA (ADR
 * 0109).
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
  drain: (db) => drainTupleOutbox(db, entitiesWriter, entitiesTuples),
});
