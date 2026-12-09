import { migratorHandler } from "@poc/db/migrator";
import { Resource } from "sst";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/** `EntitiesMigrator`, invoked on every deploy (ADR 0012). */
export const handler = migratorHandler({
  app: "entities",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.EntitiesCluster,
    database: Resource.EntitiesDatabase,
  }),
});
