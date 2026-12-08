import { migratorHandler } from "@poc/db/migrator";
import { Resource } from "sst";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * `SettingsMigrator`, invoked on every deploy (ADR 0012). Its seed adds
 * nothing, so it announces nothing and needs no Bus.
 */
export const handler = migratorHandler({
  app: "settings",
  migrations,
  seed,
  connection: () => ({
    cluster: Resource.SettingsCluster,
    database: Resource.SettingsDatabase,
  }),
});
