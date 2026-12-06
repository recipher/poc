// What Worker, Account and Home's databases have in common (ADR 0010). Each
// App declares its own database from its own infra module, through
// `declareAppDatabase`: under `sst dev` only its `<App>Database` link to the
// one local Docker container from `@poc/db`; on deployed stages its own Aurora
// Serverless v2 cluster in the stage's private network (ADR 0011), migrated on every
// deploy (ADR 0012). This module also starts the local container, and holds
// the settings the three share.

import { appRole } from "@poc/db/local/constants";

import { type DatabaseApp, localDatabase } from "./local-database";
import { titleCase } from "./names";
import type { Network } from "./vpc";

/**
 * Under `sst dev`: brings the local container up, provisions each App's
 * roles and database, then migrates and seeds them, through the root
 * `db:dev` script, which chains the `db:*` scripts that fan out to every App.
 * The chain lives in `package.json` because SST runs `command` without a
 * shell: `&&` here would reach `db:up` as arguments. The container keeps
 * running after `sst dev` exits, for tests, Isolation and e2e.
 */
if ($dev) {
  new sst.x.DevCommand("Databases", {
    dev: {
      autostart: true,
      command: "npm run db:dev",
      title: "Databases",
    },
  });
}

const production = $app.stage === "production";

/**
 * The clusters' minimum capacity. At 0 ACU a cluster pauses after
 * `pauseAfter` idle and takes about 15 s to resume. **Raise it to
 * `"0.5 ACU"` on production when production goes live.**
 */
const minCapacity = "0 ACU";

/**
 * How often an `<App>OutboxSweep` runs, which follows from `minCapacity`. A
 * cluster that can pause (at `"0 ACU"`) is swept daily, since sweeping every
 * minute would keep it awake: a stuck Event normally goes out with the next
 * write's drain, and within a day at worst. A cluster that can't pause is
 * swept every minute, so raising `minCapacity` is go-live's only edit.
 */
const outboxSweepSchedule =
  minCapacity === "0 ACU" ? "rate(1 day)" : "rate(1 minute)";

/**
 * Where Lambda keeps the RDS certificates, so `pg` can verify the cluster's
 * (Aurora Postgres 17 requires TLS, and Lambda's Node 20+ runtimes don't load
 * them by default).
 */
const rdsCertificates = { NODE_EXTRA_CA_CERTS: "/var/runtime/ca-cert.pem" };

/**
 * An `<App>Migrator`'s environment: the RDS certificates, and `SEED` off
 * production, whose data isn't fixtures.
 */
const migratorEnvironment = {
  ...rdsCertificates,
  ...(production ? {} : { SEED: "true" }),
};

/**
 * An App's database, for the App's own infra module to declare. Under `sst
 * dev` (no `network`), only `<App>Database`, to the local container. On a
 * deployed stage, `<App>Cluster`, `<App>Database` as `<app>_app`, and
 * `<App>Migrator`, run on every deploy by `<App>Migration`.
 *
 * Given `bus` (Account and Worker, which publish Events), the migrator links
 * it, to publish what a reseed announces once the seed commits.
 *
 * `migration` is the latest migration's name once the migrator has run
 * (`undefined` under `sst dev`). Give it to the App's server as
 * `<APP>_DATABASE_MIGRATION`, so the server waits for the migrator and
 * updates only when the schema changes.
 */
export function declareAppDatabase(
  app: DatabaseApp,
  network?: Network,
  { bus }: { bus?: sst.aws.Bus } = {},
) {
  const name = titleCase(app);

  if (!network) {
    const database = new sst.Linkable(`${name}Database`, {
      properties: localDatabase(app),
    });
    return { database, migration: undefined };
  }

  const cluster = new sst.aws.Aurora(
    `${name}Cluster`,
    clusterArgs(app, network),
  );

  // To rotate `<app>_app`'s password, bump `rotation` and deploy: the
  // migrator sets the new one before the server gets it.
  const password = new random.RandomPassword(`${name}DatabasePassword`, {
    length: 32,
    special: false,
    keepers: { rotation: "1" },
  });

  const database = new sst.Linkable(`${name}Database`, {
    properties: {
      host: cluster.host,
      port: cluster.port,
      database: cluster.database,
      user: appRole(app),
      password: password.result,
      ssl: true,
    },
  });

  const migrator = new sst.aws.Function(`${name}Migrator`, {
    handler: `packages/${app}/db/migrator.handler`,
    vpc: network,
    timeout: "5 minutes",
    // The master user (the cluster), and the password `<app>_app` gets;
    // for an App that publishes Events, the Bus its reseed announces to.
    link: [cluster, database, ...(bus ? [bus] : [])],
    environment: migratorEnvironment,
  });

  // Runs the migrator on every deploy, synchronously. If it throws, the
  // deploy fails here and the server isn't updated.
  const invocation = new aws.lambda.Invocation(`${name}Migration`, {
    functionName: migrator.name,
    input: JSON.stringify({}),
    triggers: { deploy: Date.now().toString() },
  });

  return { database, migration: latestMigration(invocation) };
}

/**
 * An App's `<App>OutboxSweep`: a `CronV2` on `outboxSweepSchedule` that
 * publishes whatever the App's writes left in its outbox, as `<app>_app`,
 * to `bus` (`handler`, `packages/<app>/db/sweep.handler`). In the stage's
 * private network on deployed stages; under `sst dev` it runs on the laptop
 * against the local container.
 */
export function declareOutboxSweep(
  app: DatabaseApp,
  {
    database,
    bus,
    network,
  }: { database: sst.Linkable<object>; bus: sst.aws.Bus; network?: Network },
) {
  const name = titleCase(app);
  return new sst.aws.CronV2(`${name}OutboxSweep`, {
    schedule: outboxSweepSchedule,
    function: {
      handler: `packages/${app}/db/sweep.handler`,
      vpc: network,
      link: [database, bus],
      // A paused cluster takes about 15 s to resume.
      timeout: "30 seconds",
      environment: network ? rdsCertificates : {},
    },
  });
}

/** How long `<App>FailedEvents` keeps an Event: SQS's longest, 14 days. */
const failedEventRetention = 14 * 24 * 60 * 60;

/**
 * A receiving App's `<App>Subscriber`: a Lambda on `bus` for Events whose
 * `source` is one of `sources`, applying them to the App's Copies as
 * `<app>_app` (`handler`, `packages/<app>/db/subscriber.handler`). In the
 * stage's private network on deployed stages, with a 30 s timeout and no
 * reserved concurrency. It takes `migration` as `<APP>_DATABASE_MIGRATION`,
 * so it updates only after the App's migrations have run.
 *
 * Linked to `realtime` and `nudges` too, to nudge the App's pages once a
 * Copy has changed (ADR 0016): IoT's endpoint is public, so on deployed
 * stages the publish goes out through the network's NAT instance.
 *
 * Events that fail for good go to `<App>FailedEvents`, a standard queue
 * kept for inspection: it's both the rule target's DLQ, after EventBridge's
 * default 24 h and 185 attempts, and the Lambda's on-failure destination,
 * after Lambda's default 2 retries. Under `sst dev` the handler runs on the
 * laptop against the local container.
 */
export function declareSubscriber(
  app: DatabaseApp,
  {
    database,
    bus,
    network,
    migration,
    sources,
    realtime,
    nudges,
  }: {
    database: sst.Linkable<object>;
    bus: sst.aws.Bus;
    realtime: sst.aws.Realtime;
    nudges: sst.Linkable<object>;
    network?: Network;
    migration?: $util.Input<string>;
    sources: string[];
  },
) {
  const name = titleCase(app);

  const failedEvents = new sst.aws.Queue(`${name}FailedEvents`, {
    transform: {
      queue: (args) => {
        args.messageRetentionSeconds = failedEventRetention;
      },
    },
  });

  const subscriber = bus.subscribe(
    `${name}Subscriber`,
    {
      handler: `packages/${app}/db/subscriber.handler`,
      vpc: network,
      link: [database, realtime, nudges],
      // A paused cluster takes about 15 s to resume.
      timeout: "30 seconds",
      environment: {
        ...(network ? rdsCertificates : {}),
        ...(migration
          ? { [`${app.toUpperCase()}_DATABASE_MIGRATION`]: migration }
          : {}),
      },
      // Lambda's default, set so SST creates the invoke config that carries
      // the on-failure destination.
      retries: 2,
      permissions: [
        { actions: ["sqs:SendMessage"], resources: [failedEvents.arn] },
      ],
      transform: {
        eventInvokeConfig: (args) => {
          args.destinationConfig = {
            onFailure: { destination: failedEvents.arn },
          };
        },
      },
    },
    {
      pattern: { source: sources },
      transform: {
        target: (args) => {
          args.deadLetterConfig = { arn: failedEvents.arn };
        },
      },
    },
  );

  // Lets the rule put what it couldn't deliver on the queue.
  new aws.sqs.QueuePolicy(`${name}FailedEventsPolicy`, {
    queueUrl: failedEvents.url,
    policy: aws.iam.getPolicyDocumentOutput({
      statements: [
        {
          actions: ["sqs:SendMessage"],
          resources: [failedEvents.arn],
          principals: [
            { type: "Service", identifiers: ["events.amazonaws.com"] },
          ],
          conditions: [
            {
              test: "ArnEquals",
              variable: "aws:SourceArn",
              values: [subscriber.apply((s) => s.nodes.rule.arn)],
            },
          ],
        },
      ],
    }).json,
  });

  return { subscriber, failedEvents };
}

/**
 * An App's `<App>Cluster` settings: Postgres 17 with the App's database, in
 * the stage's private subnets, pausing when idle, with production's
 * protections.
 */
function clusterArgs(app: DatabaseApp, network: Network): sst.aws.AuroraArgs {
  return {
    engine: "postgres",
    version: "17",
    database: app,
    vpc: {
      subnets: network.privateSubnets,
      securityGroups: network.securityGroups,
    },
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

/** The latest migration's name, from an `<App>Migrator` invocation's result. */
function latestMigration(invocation: aws.lambda.Invocation) {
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
