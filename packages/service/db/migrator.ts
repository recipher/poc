import { migratorHandler } from "@poc/db/migrator";
import { Resource } from "sst";

import { migrations } from "./migrations/index.ts";
import { retentionRole } from "./retention-role.ts";
import { seed } from "./seed.ts";

/**
 * `ServiceMigrator`, invoked on every deploy (ADR 0012). Its seed adds
 * nothing, so it announces nothing and needs no Bus. It also sets
 * `service_retention`'s grants, and its password from
 * `ServiceRetentionDatabase`.
 */
export const handler = migratorHandler({
  app: "service",
  migrations,
  seed,
  deleteRoles: [retentionRole],
  connection: () => ({
    cluster: Resource.ServiceCluster,
    database: Resource.ServiceDatabase,
    deleteRoles: [Resource.ServiceRetentionDatabase],
  }),
});
