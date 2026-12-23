// Track's database (ADR 0026), copied from Track's, and so from the
// platform's `infra/database.ts`
// (`declareAppDatabase`, `withRdsCertificates`), which is the reference: when the platform changes how it declares an App's
// database, change this to match. Under `sst dev`, only `TrackDatabase`,
// to Track's database in the platform's shared local container. On
// deployed stages, Track's own Aurora Serverless v2 cluster in the
// platform's private subnets, behind Track's own security group, migrated
// on every deploy (ADR 0012).

import {
  platformNetwork,
  type platformMaintenance,
} from "@poc/auth/platform-links";
import { appConnection, appRole } from "@poc/db/local/constants";

/**
 * Track's name for `@poc/db`: its owner role's, local database's and
 * `<app>_app`'s.
 */
const app = "track";

/**
 * The database's name in `TrackCluster`, named as Track's is, for a word
 * Aurora doesn't reserve. The migrator and the server read it from the
 * cluster and `TrackDatabase`, so nothing else names it.
 */
const clusterDatabase = "trackdb";

/** What joins Track's network: an `sst.aws.Function`'s or `React`'s `vpc`. */
export interface TrackNetwork {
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
 * How often `TrackOutboxSweep` runs, as the platform's: daily while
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
 * `TrackMigrator`'s environment: the RDS certificates, and `SEED` off
 * production, as the platform's (`db/seed.ts`).
 */
const migratorEnvironment = {
  ...rdsCertificates,
  ...(production ? {} : { SEED: "true" }),
};

/**
 * Under `sst dev`: brings the platform's shared local container up,
 * provisions Track's roles and database, then migrates and seeds it. SST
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
 * Track's network on a deployed stage: the platform's private subnets,
 * from `platformNetwork()`, behind a security group of Track's own, which
 * lets in Postgres from itself and from the platform's NAT instance (for
 * Session Manager). It never joins the platform's `StageSecurityGroup`, so
 * it can't reach the platform's clusters. Its route out is the platform's
 * NAT, which accepts the private subnets' traffic already.
 */
export function declareNetwork(): TrackNetwork {
  const platform = platformNetwork({ stage: $app.stage });
  const prefix = `${$app.name}-${$app.stage}`;
  const securityGroup = new aws.ec2.SecurityGroup("TrackSecurityGroup", {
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
 * Track's database. Under `sst dev` (no `network`), only
 * `TrackDatabase`, as `track_app` on the local container. On a
 * deployed stage, `TrackCluster`, `TrackDatabase` as `track_app`,
 * and `TrackMigrator`, run on every deploy by `TrackMigration`.
 *
 * `migration` is the latest migration's name once the migrator has run
 * (`undefined` under `sst dev`). Give it to Track's server as
 * `TRACK_DATABASE_MIGRATION`, so the server waits for the migrator and
 * updates only when the schema changes.
 *
 * The migrator links `bus`, the platform's from `platformBus()`, to publish
 * what's in the outbox once it's migrated and seeded (ADR 0044).
 */
export function declareDatabase(
  bus: sst.Linkable<object>,
  network?: TrackNetwork,
) {
  if (!network) {
    const database = new sst.Linkable("TrackDatabase", {
      properties: { ...appConnection(app), ssl: false },
    });
    return { database, migration: undefined };
  }

  const cluster = new sst.aws.Aurora("TrackCluster", clusterArgs(network));

  // To rotate `track_app`'s password, bump `rotation` and deploy: the
  // migrator sets the new one before the server gets it.
  const password = new random.RandomPassword("TrackDatabasePassword", {
    length: 32,
    special: false,
    keepers: { rotation: "1" },
  });

  const database = new sst.Linkable("TrackDatabase", {
    properties: {
      host: cluster.host,
      port: cluster.port,
      database: cluster.database,
      user: appRole(app),
      password: password.result,
      ssl: true,
    },
  });

  const migrator = new sst.aws.Function("TrackMigrator", {
    handler: "db/migrator.handler",
    vpc: network,
    timeout: "5 minutes",
    // The master user (the cluster), the password `track_app` gets, and
    // the platform's Bus, for what's in the outbox.
    link: [cluster, database, bus],
    environment: migratorEnvironment,
  });

  // Runs the migrator on every deploy, synchronously. If it throws, the
  // deploy fails here and the server isn't updated.
  const invocation = new aws.lambda.Invocation("TrackMigration", {
    functionName: migrator.name,
    input: JSON.stringify({}),
    triggers: { deploy: Date.now().toString() },
  });

  return { database, migration: latestMigration(invocation) };
}

/**
 * `TrackOutboxSweep`, as the platform's `declareOutboxSweep`: a `CronV2` on
 * `outboxSweepSchedule` that publishes whatever Track's writes left in its
 * outbox to the platform's Bus, as `track_app` (`db/sweep.handler`), linked
 * to `bus` with only `events:PutEvents` (ADR 0044). In Track's network on
 * deployed stages, out to the Bus through the platform's NAT; under `sst
 * dev` (no `network`) it runs on the laptop against the local container.
 * It skips its runs while Track, or the suite, is under Maintenance (ADR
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
  network?: TrackNetwork;
  /** The read grant on the Maintenance switch: `platformMaintenance()`'s. */
  maintenance: ReturnType<typeof platformMaintenance>;
}) {
  return new sst.aws.CronV2("TrackOutboxSweep", {
    schedule: outboxSweepSchedule,
    function: {
      handler: "db/sweep.handler",
      vpc: network,
      link: [database, bus],
      // A paused cluster takes about 15 s to resume.
      timeout: "30 seconds",
      // Reads the Maintenance switch, to skip its runs while Track is under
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
 * `TrackCluster`'s settings: Postgres 17 with Track's database, in the
 * platform's private subnets behind Track's security group, pausing when
 * idle, with production's protections.
 */
function clusterArgs(network: TrackNetwork): sst.aws.AuroraArgs {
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
 * The latest migration's name, from `TrackMigrator`'s result, or `none`
 * before Track has any.
 */
function latestMigration(invocation: aws.lambda.Invocation) {
  return invocation.result.apply(
    (result) =>
      (JSON.parse(result) as { migration?: string }).migration ?? "none",
  );
}

/**
 * Track's `transform.server`: gives its server function the RDS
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
