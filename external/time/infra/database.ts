// Time's database (ADR 0026), copied from Entities', and so from the
// platform's `infra/database.ts`
// (`declareAppDatabase`, `withRdsCertificates`), which is the reference: when the platform changes how it declares an App's
// database, change this to match. Under `sst dev`, only `TimeDatabase`,
// to Time's database in the platform's shared local container. On
// deployed stages, Time's own Aurora Serverless v2 cluster in the
// platform's private subnets, behind Time's own security group, migrated
// on every deploy (ADR 0012).

import {
  platformNetwork,
  type platformMaintenance,
} from "@poc/auth/platform-links";
import { appConnection, appRole } from "@poc/db/local/constants";

/**
 * Time's name for `@poc/db`: its owner role's, local database's and
 * `<app>_app`'s.
 */
const app = "time";

/**
 * The database's name in `TimeCluster`. Not `app`: Aurora reserves `time` as
 * a word of the engine and refuses it as a database name. The migrator and
 * the server read it from the cluster and `TimeDatabase`, so nothing else
 * names it.
 */
const clusterDatabase = "timedb";

/** What joins Time's network: an `sst.aws.Function`'s or `React`'s `vpc`. */
export interface TimeNetwork {
  privateSubnets: $util.Input<$util.Input<string>[]>;
  securityGroups: $util.Input<string>[];
}

const production = $app.stage === "production";

/**
 * The cluster's minimum capacity. At 0 ACU it pauses after `pauseAfter` idle
 * and takes about 15 s to resume. **Raise it to `"0.5 ACU"` on production
 * when production goes live**, as the platform's.
 */
const minCapacity = "0 ACU";

/**
 * How often `TimeOutboxSweep` runs, as the platform's sweeps: daily while
 * the cluster can pause, since sweeping every minute would keep it awake,
 * and every minute once it can't, so raising `minCapacity` is go-live's
 * only edit. A write's own drain publishes its Event at once; the sweep
 * only publishes what a drain left.
 */
const outboxSweepSchedule =
  minCapacity === "0 ACU" ? "rate(1 day)" : "rate(1 minute)";

/**
 * Where Lambda keeps the RDS certificates, so `pg` can verify the cluster's
 * (Aurora Postgres 17 requires TLS, and Lambda's Node 20+ runtimes don't load
 * them by default).
 */
export const rdsCertificates = {
  NODE_EXTRA_CA_CERTS: "/var/runtime/ca-cert.pem",
};

/**
 * `TimeMigrator`'s environment: the RDS certificates, and `SEED` off
 * production, as the platform's: Time's Copies of the seeded Accounts and
 * Workers (`db/seed.ts`).
 */
const migratorEnvironment = {
  ...rdsCertificates,
  ...(production ? {} : { SEED: "true" }),
};

/**
 * Under `sst dev`: brings the platform's shared local container up,
 * provisions Time's roles and database, then migrates and seeds it. SST
 * runs `command` without a shell, so the chain is `db:dev` in
 * `package.json`. The container keeps running after `sst dev` exits, for
 * tests and Isolation.
 */
export function declareLocalDatabase() {
  new sst.x.DevCommand("Database", {
    dev: { autostart: true, command: "npm run db:dev", title: "Database" },
  });
}

/**
 * Time's network on a deployed stage: the platform's private subnets,
 * from `platformNetwork()`, behind a security group of Time's own, which
 * lets in Postgres from itself and from the platform's NAT instance (for
 * Session Manager). It never joins the platform's `StageSecurityGroup`, so
 * it can't reach the platform's clusters. Its route out is the platform's
 * NAT, which accepts the private subnets' traffic already.
 */
export function declareNetwork(): TimeNetwork {
  const platform = platformNetwork({ stage: $app.stage });
  const prefix = `${$app.name}-${$app.stage}`;
  const securityGroup = new aws.ec2.SecurityGroup("TimeSecurityGroup", {
    vpcId: platform.vpcId,
    description: `${prefix} database, migrator and server`,
    ingress: [
      { protocol: "tcp", fromPort: 5432, toPort: 5432, self: true },
      {
        protocol: "tcp",
        fromPort: 5432,
        toPort: 5432,
        securityGroups: [platform.natSecurityGroupId],
      },
    ],
    egress: [
      { protocol: "-1", fromPort: 0, toPort: 0, cidrBlocks: ["0.0.0.0/0"] },
    ],
    tags: { Name: prefix },
  });
  return {
    privateSubnets: platform.privateSubnetIds,
    securityGroups: [securityGroup.id],
  };
}

/**
 * Time's database. Under `sst dev` (no `network`), only
 * `TimeDatabase`, as `time_app` on the local container. On a
 * deployed stage, `TimeCluster`, `TimeDatabase` as `time_app`,
 * and `TimeMigrator`, run on every deploy by `TimeMigration`.
 *
 * `migration` is the latest migration's name once the migrator has run
 * (`undefined` under `sst dev`). Give it to Time's server as
 * `TIME_DATABASE_MIGRATION`, so the server waits for the migrator and
 * updates only when the schema changes.
 *
 * The migrator links `bus`, the platform's from `platformBus()`, to publish
 * what's in the outbox once it's migrated and seeded (ADR 0044).
 */
export function declareDatabase(
  bus: sst.Linkable<object>,
  network?: TimeNetwork,
) {
  if (!network) {
    const database = new sst.Linkable("TimeDatabase", {
      properties: { ...appConnection(app), ssl: false },
    });
    return { database, migration: undefined };
  }

  const cluster = new sst.aws.Aurora("TimeCluster", clusterArgs(network));

  // To rotate `time_app`'s password, bump `rotation` and deploy: the
  // migrator sets the new one before the server gets it.
  const password = new random.RandomPassword("TimeDatabasePassword", {
    length: 32,
    special: false,
    keepers: { rotation: "1" },
  });

  const database = new sst.Linkable("TimeDatabase", {
    properties: {
      host: cluster.host,
      port: cluster.port,
      database: cluster.database,
      user: appRole(app),
      password: password.result,
      ssl: true,
    },
  });

  const migrator = new sst.aws.Function("TimeMigrator", {
    handler: "db/migrator.handler",
    vpc: network,
    timeout: "5 minutes",
    // The master user (the cluster), the password `time_app` gets, and
    // the platform's Bus, for what's in the outbox.
    link: [cluster, database, bus],
    environment: migratorEnvironment,
  });

  // Runs the migrator on every deploy, synchronously. If it throws, the
  // deploy fails here and the server isn't updated.
  const invocation = new aws.lambda.Invocation("TimeMigration", {
    functionName: migrator.name,
    input: JSON.stringify({}),
    triggers: { deploy: Date.now().toString() },
  });

  return { database, migration: latestMigration(invocation) };
}

/**
 * `TimeOutboxSweep`, as the platform's `declareOutboxSweep`: a `CronV2` on
 * `outboxSweepSchedule` that publishes whatever Time's writes left in its
 * outbox to the platform's Bus, as `time_app` (`db/sweep.handler`), linked
 * to `bus` with only `events:PutEvents` (ADR 0044). In Time's network on
 * deployed stages, out to the Bus through the platform's NAT; under `sst
 * dev` (no `network`) it runs on the laptop against the local container.
 * It skips its runs while Time, or the suite, is under Maintenance (ADR
 * 0048).
 */
export function declareOutboxSweep({
  database,
  bus,
  network,
  maintenance,
}: {
  database: sst.Linkable<object>;
  bus: sst.Linkable<object>;
  network?: TimeNetwork;
  /** The read grant on the Maintenance switch: `platformMaintenance()`'s. */
  maintenance: ReturnType<typeof platformMaintenance>;
}) {
  return new sst.aws.CronV2("TimeOutboxSweep", {
    schedule: outboxSweepSchedule,
    function: {
      handler: "db/sweep.handler",
      vpc: network,
      link: [database, bus],
      // A paused cluster takes about 15 s to resume.
      timeout: "30 seconds",
      // Reads the Maintenance switch, to skip its runs while Time is under
      // Maintenance (ADR 0048).
      permissions: maintenance.permissions,
      environment: {
        ...(network ? rdsCertificates : {}),
        ...maintenance.environment,
      },
    },
  });
}

/**
 * `TimeCluster`'s settings: Postgres 17 with Time's database, in the
 * platform's private subnets behind Time's security group, pausing when
 * idle, with production's protections.
 */
function clusterArgs(network: TimeNetwork): sst.aws.AuroraArgs {
  return {
    engine: "postgres",
    version: "17",
    database: clusterDatabase,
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

/**
 * The latest migration's name, from `TimeMigrator`'s result, or `none`
 * before Time has any.
 */
function latestMigration(invocation: aws.lambda.Invocation) {
  return invocation.result.apply(
    (result) =>
      (JSON.parse(result) as { migration?: string }).migration ?? "none",
  );
}

/**
 * Time's `transform.server`: gives its server function the RDS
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
