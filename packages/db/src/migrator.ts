import { Resource } from "sst";

import { createDb, type Connection } from "./create-db.ts";
import { migrate, type Migrations } from "./migrate.ts";
import { runSeed, type Seed } from "./seed.ts";

export interface MigratorOptions<DB> {
  /** The App's name: its links are `<App>Cluster` and `<App>Database`. */
  app: string;
  migrations: Migrations;
  seed: Seed<DB>;
}

/** `<App>Cluster`'s link, an `sst.aws.Aurora`'s: its master user. */
interface ClusterLink {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
}

/**
 * The deployed migrator, a Lambda handler invoked on every deploy (ADR
 * 0012). As the cluster's master user, it runs the role step, setting
 * `<app>_app`'s password from `<App>Database`, then the App's migrations,
 * then, only if `SEED` is set, the seed in one transaction. A failed
 * migration or seed throws, which fails the deploy; a failed migration
 * seeds nothing. Returns the latest migration's name, which the App's
 * server takes, so it updates only when the schema changes.
 */
export function migratorHandler<DB>({
  app,
  migrations,
  seed,
}: MigratorOptions<DB>): () => Promise<{ migration: string | undefined }> {
  const name = `${app[0].toUpperCase()}${app.slice(1)}`;
  return async () => {
    const links = Resource as unknown as Record<string, unknown>;
    const cluster = links[`${name}Cluster`] as ClusterLink;
    const database = links[`${name}Database`] as Connection;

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
      if (process.env.SEED) await runSeed(db, seed);
      return result;
    } finally {
      await db.destroy();
    }
  };
}
