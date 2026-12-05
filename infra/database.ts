// What Worker, Account and Home's databases have in common (ADR 0010). Each
// App declares its own database in its own infra module: under `sst dev`
// only its `<App>Database` link to the one local Docker container from
// `@poc/db`; on deployed stages its own Aurora Serverless v2 cluster in the
// stage's VPC (ADR 0011), migrated on every deploy (ADR 0012). This module
// starts the local container, and holds the settings and small helpers the
// three share.

import { appConnection } from "@poc/db/local/constants";

/**
 * Under `sst dev`: brings the local container up, provisions each App's
 * roles and database, then migrates and seeds them, through the root `db:*`
 * scripts, which fan out to every App. The container keeps running after
 * `sst dev` exits, for tests, Isolation and e2e.
 */
if ($dev) {
  new sst.x.DevCommand("Databases", {
    dev: {
      autostart: true,
      command: "npm run db:up && npm run db:migrate && npm run db:seed",
      title: "Databases",
    },
  });
}

/** The Apps with a database of their own. */
export type DatabaseApp = "worker" | "account" | "home";

const production = $app.stage === "production";

/**
 * The clusters' minimum capacity. At 0 ACU a cluster pauses after
 * `pauseAfter` idle and takes about 15 s to resume. **Raise it to
 * `"0.5 ACU"` on production when production goes live.**
 */
const minCapacity = "0 ACU";

/**
 * Where Lambda keeps the RDS certificates, so `pg` can verify the cluster's
 * (Aurora Postgres 17 requires TLS, and Lambda's Node 20+ runtimes don't load
 * them by default).
 */
const rdsCertificates = { NODE_EXTRA_CA_CERTS: "/var/runtime/ca-cert.pem" };

/**
 * An App's `<App>Database` properties under `sst dev`: its `<app>_app` role
 * on the local container, from the same constants the `db:*` scripts use,
 * so the personal stage's links (which Isolation reads through `sst shell`)
 * hold the local values.
 */
export function localDatabase(app: DatabaseApp) {
  return { ...appConnection(app), ssl: false };
}

/**
 * An App's `<App>Cluster` settings: Postgres 17 with the App's database, in
 * the stage's VPC, pausing when idle, with production's protections.
 */
export function clusterArgs(
  app: DatabaseApp,
  vpc: sst.aws.Vpc,
): sst.aws.AuroraArgs {
  return {
    engine: "postgres",
    version: "17",
    database: app,
    vpc,
    scaling: { min: minCapacity, max: "2 ACU", pauseAfter: "30 minutes" },
    transform: {
      clusterParameterGroup: (args) => {
        // Drops idle connections, such as a warm server's pool, after 10
        // minutes, so the cluster can pause.
        args.parameters = [
          { name: "idle_session_timeout", value: String(10 * 60 * 1000) },
        ];
      },
      cluster: (args) => {
        if (!production) return;
        args.deletionProtection = true;
        args.skipFinalSnapshot = false;
        args.finalSnapshotIdentifier = `${$app.name}-${$app.stage}-${app}-final`;
        args.backupRetentionPeriod = 35;
      },
    },
  };
}

/**
 * An `<App>Migrator`'s environment: the RDS certificates, and `SEED` off
 * production, whose data isn't fixtures.
 */
export const migratorEnvironment = {
  ...rdsCertificates,
  ...(production ? {} : { SEED: "true" }),
};

/**
 * The latest migration's name, from an `<App>Migrator` invocation's result.
 * Give it to the App's server as `<APP>_DATABASE_MIGRATION`, so the server
 * waits for the migrator and updates only when the schema changes.
 */
export function latestMigration(invocation: aws.lambda.Invocation) {
  return invocation.result.apply(
    (result) => (JSON.parse(result) as { migration: string }).migration,
  );
}

/**
 * An App's `transform.server`: gives its server function the RDS
 * certificates on deployed stages. Only the server's environment, not the
 * build's, where the path doesn't exist.
 */
export function withRdsCertificates(args: sst.aws.FunctionArgs): undefined {
  if ($dev) return;
  args.environment = $output(args.environment).apply((environment) => ({
    ...environment,
    ...rdsCertificates,
  }));
}
