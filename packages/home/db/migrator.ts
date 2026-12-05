import { migratorHandler } from "@poc/db/migrator";
import { Resource } from "sst";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/** `HomeMigrator`, invoked on every deploy (ADR 0012). */
export const handler = migratorHandler({
  app: "home",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.HomeCluster,
    database: Resource.HomeDatabase,
  }),
});
