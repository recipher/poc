// Each App's own Postgres database (ADR 0010). Under `sst dev`, they live in
// the one local Docker container from `@poc/db`; on deployed stages, each App
// has its own Aurora Serverless v2 cluster in the stage's VPC (ADR 0011),
// migrated on every deploy (ADR 0012).

import { appConnection, appRole } from "@poc/db/local/constants";

import { vpc } from "./vpc";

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
 * An App's database. `link` is `<App>Database`, what the App links: its
 * read-only `<app>_app` role as `{ host, port, database, user, password,
 * ssl }`, what `createDb` takes. Under `sst dev`, the local container's,
 * from the same constants the `db:*` scripts use, so the personal stage's
 * links (which Isolation reads through `sst shell`) hold the local values,
 * and nothing else is created.
 *
 * On deployed stages it also makes `<App>Cluster`, `<App>Migrator` and its
 * invocation on every deploy, and returns `migration`, the latest
 * migration's name once the migrator has run. Give it to the App's server as
 * `<APP>_DATABASE_MIGRATION`, so the server waits for the migrator and
 * updates only when the schema changes. The App's `sst.aws.React` also needs
 * the stage's `vpc`, a 30 second `server.timeout` (a paused cluster resumes
 * in about 15 s), and `withRdsCertificates` as its `transform.server`.
 */
export function appDatabase(app: DatabaseApp) {
  const Name = `${app[0].toUpperCase()}${app.slice(1)}`;
  const link = (properties: Record<string, $util.Input<unknown>>) =>
    new sst.Linkable(`${Name}Database`, { properties });

  if (!vpc) {
    return {
      link: link({ ...appConnection(app), ssl: false }),
      migration: undefined,
    };
  }

  const cluster = new sst.aws.Aurora(`${Name}Cluster`, {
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
  });

  // To rotate `<app>_app`'s password, bump `rotation` and deploy: the
  // migrator sets the new one before the App's server gets it.
  const password = new random.RandomPassword(`${Name}DatabasePassword`, {
    length: 32,
    special: false,
    keepers: { rotation: "1" },
  });

  const database = link({
    host: cluster.host,
    port: cluster.port,
    database: cluster.database,
    user: appRole(app),
    password: password.result,
    ssl: true,
  });

  const migrator = new sst.aws.Function(`${Name}Migrator`, {
    handler: `packages/${app}/db/migrator.handler`,
    vpc,
    timeout: "5 minutes",
    // The master user (the cluster), and the password `<app>_app` gets.
    link: [cluster, database],
    environment: {
      ...rdsCertificates,
      // Never on production, whose data isn't fixtures.
      ...(production ? {} : { SEED: "true" }),
    },
  });

  // Runs the migrator on every deploy, synchronously. If it throws, the
  // deploy fails here and the App's server isn't updated.
  const invocation = new aws.lambda.Invocation(`${Name}Migration`, {
    functionName: migrator.name,
    input: JSON.stringify({}),
    triggers: { deploy: Date.now().toString() },
  });

  return {
    link: database,
    migration: invocation.result.apply(
      (result) => (JSON.parse(result) as { migration: string }).migration,
    ),
  };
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
