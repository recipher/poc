import { migratorHandler } from "@poc/db/migrator";
import { drainOutbox } from "@poc/events/server";
import { Resource } from "sst";

import { publisher } from "../app/lib/publisher.server.ts";
import { erasureRole } from "./erasure-role.ts";
import { migrations } from "./migrations/index.ts";
import { retentionRole } from "./retention-role.ts";
import { seed } from "./seed.ts";

/**
 * `FilesMigrator`, invoked on every deploy (ADR 0012): migrates Files'
 * database, sets the passwords of `files_app`, `files_retention` and
 * `files_erasure`, and off production seeds it, then publishes what's in the outbox to the platform's Bus (ADR 0044):
 * what it can't, the sweep will.
 */
export const handler = migratorHandler({
  app: "files",
  migrations,
  seed,
  deleteRoles: [retentionRole, erasureRole],
  connection: () => ({
    cluster: Resource.FilesCluster,
    database: Resource.FilesDatabase,
    deleteRoles: [
      Resource.FilesRetentionDatabase,
      Resource.FilesErasureDatabase,
    ],
  }),
  publish: (db) => drainOutbox(db, publisher),
});
