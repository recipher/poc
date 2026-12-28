// Files' database (ADR 0026), copied from Track's, and so from the
// platform's `infra/database.ts` (`declareAppDatabase`,
// `withRdsCertificates`), which is the reference: when the platform changes
// how it declares an App's database, change this to match. Under `sst dev`, only
// `FilesDatabase` and `FilesErasureDatabase`, to Files' database in the platform's shared local container. On
// deployed stages, Files' own Aurora Serverless v2 cluster in the
// platform's private subnets, behind Files' own security group, migrated
// on every deploy (ADR 0012).

import {
  platformNetwork,
  type platformMaintenance,
} from "@poc/auth/platform-links";
import {
  appConnection,
  appRole,
  roleConnection,
} from "@poc/db/local/constants";

import { erasureRole } from "../db/erasure-role";
import { retentionRole } from "../db/retention-role";

/**
 * Files' name for `@poc/db`: its owner role's, local database's and
 * `<app>_app`'s.
 */
const app = "files";

/**
 * The database's name in `FilesCluster`, named as Track's is, for a word
 * Aurora doesn't reserve. The migrator and the server read it from the
 * cluster and `FilesDatabase`, so nothing else names it.
 */
const clusterDatabase = "filesdb";

/** What joins Files' network: an `sst.aws.Function`'s or `React`'s `vpc`. */
export interface FilesNetwork {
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
 * How often `FilesOutboxSweep` runs, as the platform's: daily while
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
 * `FilesMigrator`'s environment: the RDS certificates, and `SEED` off
 * production, as the platform's (`db/seed.ts`).
 */
const migratorEnvironment = {
  ...rdsCertificates,
  ...(production ? {} : { SEED: "true" }),
};

/**
 * Under `sst dev`: brings the platform's shared local container up,
 * provisions Files' roles and database, then migrates and seeds it. SST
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
 * Files' network on a deployed stage: the platform's private subnets,
 * from `platformNetwork()`, behind a security group of Files' own, which
 * lets in Postgres from itself and from the platform's NAT instance (for
 * Session Manager). It never joins the platform's `StageSecurityGroup`, so
 * it can't reach the platform's clusters. Its route out is the platform's
 * NAT, which accepts the private subnets' traffic already.
 */
export function declareNetwork(): FilesNetwork {
  const platform = platformNetwork({ stage: $app.stage });
  const prefix = `${$app.name}-${$app.stage}`;
  const securityGroup = new aws.ec2.SecurityGroup("FilesSecurityGroup", {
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
 * Files' database. Under `sst dev` (no `network`), only
 * `FilesDatabase`, as `files_app` on the local container, and
 * `FilesErasureDatabase`, as `files_erasure`, for the server alone, to Erase.
 * On a deployed stage, `FilesCluster`, both of those,
 * `FilesRetentionDatabase` as `files_retention`, for `FilesHourlyJob` alone,
 * and `FilesMigrator`, run on every deploy by `FilesMigration`.
 *
 * `migration` is the latest migration's name once the migrator has run
 * (`undefined` under `sst dev`). Give it to Files' server as
 * `FILES_DATABASE_MIGRATION`, so the server waits for the migrator and
 * updates only when the schema changes.
 *
 * The migrator links `bus`, the platform's from `platformBus()`, to publish
 * what's in the outbox once it's migrated and seeded (ADR 0044).
 */
export function declareDatabase(
  bus: sst.Linkable<object>,
  network?: FilesNetwork,
) {
  if (!network) {
    const database = new sst.Linkable("FilesDatabase", {
      properties: { ...appConnection(app), ssl: false },
    });
    const erasureDatabase = new sst.Linkable("FilesErasureDatabase", {
      properties: { ...roleConnection(erasureRole.role, app), ssl: false },
    });
    return {
      database,
      erasureDatabase,
      retentionDatabase: undefined,
      migration: undefined,
    };
  }

  const cluster = new sst.aws.Aurora("FilesCluster", clusterArgs(network));

  // To rotate `files_app`'s password, bump `rotation` and deploy: the
  // migrator sets the new one before the server gets it.
  const password = new random.RandomPassword("FilesDatabasePassword", {
    length: 32,
    special: false,
    keepers: { rotation: "1" },
  });

  const database = new sst.Linkable("FilesDatabase", {
    properties: {
      host: cluster.host,
      port: cluster.port,
      database: cluster.database,
      user: appRole(app),
      password: password.result,
      ssl: true,
    },
  });

  // To rotate `files_retention`'s password, bump `rotation` and deploy.
  const retentionPassword = new random.RandomPassword(
    "FilesRetentionDatabasePassword",
    { length: 32, special: false, keepers: { rotation: "1" } },
  );

  const retentionDatabase = new sst.Linkable("FilesRetentionDatabase", {
    properties: {
      host: cluster.host,
      port: cluster.port,
      database: cluster.database,
      user: retentionRole.role,
      password: retentionPassword.result,
      ssl: true,
    },
  });

  // To rotate `files_erasure`'s password, bump `rotation` and deploy.
  const erasurePassword = new random.RandomPassword(
    "FilesErasureDatabasePassword",
    { length: 32, special: false, keepers: { rotation: "1" } },
  );

  const erasureDatabase = new sst.Linkable("FilesErasureDatabase", {
    properties: {
      host: cluster.host,
      port: cluster.port,
      database: cluster.database,
      user: erasureRole.role,
      password: erasurePassword.result,
      ssl: true,
    },
  });

  const migrator = new sst.aws.Function("FilesMigrator", {
    handler: "db/migrator.handler",
    vpc: network,
    timeout: "5 minutes",
    // The master user (the cluster), the passwords `files_app`,
    // `files_retention` and `files_erasure` get, and the platform's Bus, for what's in the
    // outbox.
    link: [cluster, database, retentionDatabase, erasureDatabase, bus],
    environment: migratorEnvironment,
  });

  // Runs the migrator on every deploy, synchronously. If it throws, the
  // deploy fails here and the server isn't updated.
  const invocation = new aws.lambda.Invocation("FilesMigration", {
    functionName: migrator.name,
    input: JSON.stringify({}),
    triggers: { deploy: Date.now().toString() },
  });

  return {
    database,
    erasureDatabase,
    retentionDatabase,
    migration: latestMigration(invocation),
  };
}

/**
 * `FilesOutboxSweep`, as the platform's `declareOutboxSweep`: a `CronV2` on
 * `outboxSweepSchedule` that publishes whatever Files' writes left in its
 * outbox to the platform's Bus, as `files_app` (`db/sweep.handler`), linked
 * to `bus` with only `events:PutEvents` (ADR 0044). In Files' network on
 * deployed stages, out to the Bus through the platform's NAT; under `sst
 * dev` (no `network`) it runs on the laptop against the local container.
 * It skips its runs while Files, or the suite, is under Maintenance (ADR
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
  network?: FilesNetwork;
  /** The read grant on the Maintenance switch: `platformMaintenance()`'s. */
  maintenance: ReturnType<typeof platformMaintenance>;
}) {
  return new sst.aws.CronV2("FilesOutboxSweep", {
    schedule: outboxSweepSchedule,
    function: {
      handler: "db/sweep.handler",
      vpc: network,
      link: [database, bus],
      // A paused cluster takes about 15 s to resume.
      timeout: "30 seconds",
      // Reads the Maintenance switch, to skip its runs while Files is under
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
 * `FilesCluster`'s settings: Postgres 17 with Files' database, in the
 * platform's private subnets behind Files' security group, pausing when
 * idle, with production's protections.
 */
function clusterArgs(network: FilesNetwork): sst.aws.AuroraArgs {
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
 * The latest migration's name, from `FilesMigrator`'s result, or `none`
 * before Files has any.
 */
function latestMigration(invocation: aws.lambda.Invocation) {
  return invocation.result.apply(
    (result) =>
      (JSON.parse(result) as { migration?: string }).migration ?? "none",
  );
}

/**
 * Files' `transform.server`: gives its server function the RDS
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
