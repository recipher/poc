import type { Kysely } from "kysely";

import { createDb, type Connection } from "./create-db.ts";
import type { DeleteRole } from "./delete-role.ts";
import { migrate, type Migrations } from "./migrate.ts";
import { runSeed, type Seed } from "./seed.ts";

/** The cluster's master user, as an `sst.aws.Aurora` link gives it. */
export interface ClusterConnection {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
}

export interface MigratorConnection {
  /** `<App>Cluster`: the master user, which migrates and seeds. */
  cluster: ClusterConnection;
  /** `<App>Database`: `<app>_app`'s password, and whether to use TLS. */
  database: Connection;
  /** Each delete role's link, matched by its `user`. */
  deleteRoles?: Connection[];
}

export interface MigratorOptions<DB> {
  app: string;
  migrations: Migrations;
  seed: Seed<DB>;
  deleteRoles?: DeleteRole[];
  /**
   * Read on each invocation, not when the handler is made:
   * `() => ({ cluster: Resource.WorkerCluster, database: Resource.WorkerDatabase })`.
   */
  connection: () => MigratorConnection;
  /**
   * Publishes what the seed announced, once it has committed: for an App
   * that publishes Events, `(db) => drainOutbox(db, publisher)` from
   * `@poc/events/server`. A failure is logged and doesn't fail the deploy,
   * since the App's outbox sweep publishes what it leaves.
   */
  publish?: (db: Kysely<DB>) => Promise<void>;
  /**
   * Drains what the migrations and any seed left for others, once they've
   * committed, seeding or not: for an App that writes FGA tuples, its tuple
   * outbox, `(db) => drainTupleOutbox(db, writer, source)` from
   * `@poc/fga/server`, which a backfill migration fills (ADR 0034). A
   * failure is logged and doesn't fail the deploy, since the App's sweep
   * drains what it leaves.
   */
  drain?: (db: Kysely<DB>) => Promise<void>;
}

/**
 * Deployed migrator Lambda handler invoked on every deploy (ADR 0012).
 * Returns the latest migration's name, which the App's server takes, so it
 * updates only when the schema changes.
 */
export function migratorHandler<DB>({
  app,
  migrations,
  seed,
  connection,
  publish,
  drain,
  deleteRoles = [],
}: MigratorOptions<DB>): () => Promise<{ migration: string | undefined }> {
  return async () => {
    const { cluster, database, deleteRoles: links = [] } = connection();
    const deleteRolesWithPasswords = deleteRoles.map((deleteRole) => {
      const link = links.find(({ user }) => user === deleteRole.role);
      if (!link) throw new Error(`No link gives ${deleteRole.role}'s password`);
      return { ...deleteRole, password: link.password };
    });

    const db = createDb<DB>(
      {
        host: cluster.host,
        port: cluster.port,
        database: cluster.database,
        user: cluster.username,
        password: cluster.password,
        ssl: database.ssl,
      },
      // A paused cluster takes about 15 s to resume.
      { max: 1, connectionTimeoutMillis: 60_000 },
    );
    try {
      const result = await migrate(db, {
        app,
        appPassword: database.password,
        migrations,
        deleteRoles: deleteRolesWithPasswords,
      });
      if (process.env.SEED) {
        await runSeed(db, seed);
        await publish?.(db).catch((error: unknown) => {
          console.error(
            "Couldn't publish what the seed announced; the sweep will.",
            error,
          );
        });
      }
      await drain?.(db).catch((error: unknown) => {
        console.error(
          "Couldn't drain what the migrations and seed left; the sweep will.",
          error,
        );
      });
      return result;
    } finally {
      await db.destroy();
    }
  };
}
