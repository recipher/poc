// Expenses' database (ADR 0026), copied from Expenses', and so from the
// platform's `infra/database.ts`
// (`declareAppDatabase`, `withRdsCertificates`), which is the reference: when the platform changes how it declares an App's
// database, change this to match. Under `sst dev`, only `ExpensesDatabase`,
// to Expenses' database in the platform's shared local container. On
// deployed stages, Expenses' own Aurora Serverless v2 cluster in the
// platform's private subnets, behind Expenses' own security group, migrated
// on every deploy (ADR 0012).

import { platformNetwork } from "@poc/auth/platform-links";
import { appConnection, appRole } from "@poc/db/local/constants";

/**
 * Expenses' name for `@poc/db`: its owner role's, local database's and
 * `<app>_app`'s.
 */
const app = "expenses";

/**
 * The database's name in `ExpensesCluster`, named as Expenses' is, for a word
 * Aurora doesn't reserve. The migrator and the server read it from the
 * cluster and `ExpensesDatabase`, so nothing else names it.
 */
const clusterDatabase = "expensesdb";

/** What joins Expenses' network: an `sst.aws.Function`'s or `React`'s `vpc`. */
export interface ExpensesNetwork {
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
 * Where Lambda keeps the RDS certificates, so `pg` can verify the cluster's
 * (Aurora Postgres 17 requires TLS, and Lambda's Node 20+ runtimes don't load
 * them by default).
 */
export const rdsCertificates = {
  NODE_EXTRA_CA_CERTS: "/var/runtime/ca-cert.pem",
};

/**
 * `ExpensesMigrator`'s environment: the RDS certificates, and `SEED` off
 * production, as the platform's (`db/seed.ts`).
 */
const migratorEnvironment = {
  ...rdsCertificates,
  ...(production ? {} : { SEED: "true" }),
};

/**
 * Under `sst dev`: brings the platform's shared local container up,
 * provisions Expenses' roles and database, then migrates and seeds it. SST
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
 * Expenses' network on a deployed stage: the platform's private subnets,
 * from `platformNetwork()`, behind a security group of Expenses' own, which
 * lets in Postgres from itself and from the platform's NAT instance (for
 * Session Manager). It never joins the platform's `StageSecurityGroup`, so
 * it can't reach the platform's clusters. Its route out is the platform's
 * NAT, which accepts the private subnets' traffic already.
 */
export function declareNetwork(): ExpensesNetwork {
  const platform = platformNetwork({ stage: $app.stage });
  const prefix = `${$app.name}-${$app.stage}`;
  const securityGroup = new aws.ec2.SecurityGroup("ExpensesSecurityGroup", {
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
 * Expenses' database. Under `sst dev` (no `network`), only
 * `ExpensesDatabase`, as `expenses_app` on the local container. On a
 * deployed stage, `ExpensesCluster`, `ExpensesDatabase` as `expenses_app`,
 * and `ExpensesMigrator`, run on every deploy by `ExpensesMigration`.
 *
 * `migration` is the latest migration's name once the migrator has run
 * (`undefined` under `sst dev`). Give it to Expenses' server as
 * `EXPENSES_DATABASE_MIGRATION`, so the server waits for the migrator and
 * updates only when the schema changes.
 */
export function declareDatabase(network?: ExpensesNetwork) {
  if (!network) {
    const database = new sst.Linkable("ExpensesDatabase", {
      properties: { ...appConnection(app), ssl: false },
    });
    return { database, migration: undefined };
  }

  const cluster = new sst.aws.Aurora("ExpensesCluster", clusterArgs(network));

  // To rotate `expenses_app`'s password, bump `rotation` and deploy: the
  // migrator sets the new one before the server gets it.
  const password = new random.RandomPassword("ExpensesDatabasePassword", {
    length: 32,
    special: false,
    keepers: { rotation: "1" },
  });

  const database = new sst.Linkable("ExpensesDatabase", {
    properties: {
      host: cluster.host,
      port: cluster.port,
      database: cluster.database,
      user: appRole(app),
      password: password.result,
      ssl: true,
    },
  });

  const migrator = new sst.aws.Function("ExpensesMigrator", {
    handler: "db/migrator.handler",
    vpc: network,
    timeout: "5 minutes",
    // The master user (the cluster), and the password `expenses_app` gets.
    link: [cluster, database],
    environment: migratorEnvironment,
  });

  // Runs the migrator on every deploy, synchronously. If it throws, the
  // deploy fails here and the server isn't updated.
  const invocation = new aws.lambda.Invocation("ExpensesMigration", {
    functionName: migrator.name,
    input: JSON.stringify({}),
    triggers: { deploy: Date.now().toString() },
  });

  return { database, migration: latestMigration(invocation) };
}

/**
 * `ExpensesCluster`'s settings: Postgres 17 with Expenses' database, in the
 * platform's private subnets behind Expenses' security group, pausing when
 * idle, with production's protections.
 */
function clusterArgs(network: ExpensesNetwork): sst.aws.AuroraArgs {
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
 * The latest migration's name, from `ExpensesMigrator`'s result, or `none`
 * before Expenses has any.
 */
function latestMigration(invocation: aws.lambda.Invocation) {
  return invocation.result.apply(
    (result) =>
      (JSON.parse(result) as { migration?: string }).migration ?? "none",
  );
}

/**
 * Expenses' `transform.server`: gives its server function the RDS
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
