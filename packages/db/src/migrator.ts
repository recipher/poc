import type { Kysely } from "kysely";

import { createDb, type Connection } from "./create-db.ts";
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

/** What the migrator connects with. */
export interface MigratorConnection {
  /** `<App>Cluster`: the master user, which migrates and seeds. */
  cluster: ClusterConnection;
  /** `<App>Database`: `<app>_app`'s password, and whether to use TLS. */
  database: Connection;
}

export interface MigratorOptions<DB> {
  /** The App's name, for its `<app>_app` role. */
  app: string;
  migrations: Migrations;
  seed: Seed<DB>;
  /**
   * The links, read on each invocation, not when the handler is made:
   * `() => ({ cluster: Resource.WorkerCluster, database:
   * Resource.WorkerDatabase })`.
   */
  connection: () => MigratorConnection;
  /**
   * Publishes what the seed announced, once it has committed: for an App
   * that publishes Events, `(db) => drainOutbox(db, publisher)` from
   * `@poc/events/server`. A failure is logged and doesn't fail the deploy,
   * since the App's outbox sweep publishes what it leaves.
   */
  publish?: (db: Kysely<DB>) => Promise<void>;
}

/**
 * The deployed migrator, a Lambda handler invoked on every deploy (ADR
 * 0012). As the cluster's master user, it runs the role step, setting
 * `<app>_app`'s password from `<App>Database`, then the App's migrations,
 * then, only if `SEED` is set, the seed in one transaction and, once it
 * commits, `publish`. A failed migration or seed throws, which fails the
 * deploy; a failed migration seeds nothing. A failed `publish` is logged. Returns the latest migration's name, which the App's
 * server takes, so it updates only when the schema changes.
 */
export function migratorHandler<DB>({
  app,
  migrations,
  seed,
  connection,
  publish,
}: MigratorOptions<DB>): () => Promise<{ migration: string | undefined }> {
  return async () => {
    const { cluster, database } = connection();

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
      return result;
    } finally {
      await db.destroy();
    }
  };
}
