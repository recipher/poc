// What Worker, Account, Home, Settings and Service's databases have in common
// (ADR 0010). Each App declares its own database from its own infra module,
// through `declareAppDatabase`: under `sst dev` only its `<App>Database` link
// to the one local Docker container from `@poc/db`; on deployed stages its own
// Aurora Serverless v2 cluster in the stage's private network (ADR 0011),
// migrated on every deploy (ADR 0012). This module also starts the local container, and holds
// the settings they share.

import { appRole } from "@poc/db/local/constants";

import { maintenanceServer } from "./maintenance";
import { declareBusSubscriber } from "./subscriber";
import {
  type DatabaseApp,
  localDatabase,
  localRoleDatabase,
} from "./local-database";
import { roleName, titleCase } from "./names";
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
export const rdsCertificates = {
  NODE_EXTRA_CA_CERTS: "/var/runtime/ca-cert.pem",
};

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
 * it, to publish what a reseed announces once the seed commits. Given
 * `links` (Worker's FGA links), the migrator links those too, for its
 * `drain` (ADR 0034).
 *
 * Given `deleteRoles` (Service's `service_retention`), each gets its own
 * link, `<Role>Database` (`ServiceRetentionDatabase`), returned in
 * `deleteRoles` in the same order: on deployed stages with its own
 * `RandomPassword`, which the migrator links and sets, as it does
 * `<app>_app`'s. The role's grants are the App's (`@poc/db`'s `DeleteRole`).
 *
 * `migration` is the latest migration's name once the migrator has run
 * (`undefined` under `sst dev`). Give it to the App's server as
 * `<APP>_DATABASE_MIGRATION`, so the server waits for the migrator and
 * updates only when the schema changes.
 */
export function declareAppDatabase(
  app: DatabaseApp,
  network?: Network,
  {
    bus,
    deleteRoles = [],
    links = [],
  }: { bus?: sst.aws.Bus; deleteRoles?: string[]; links?: unknown[] } = {},
) {
  const name = titleCase(app);

  if (!network) {
    const database = new sst.Linkable(`${name}Database`, {
      properties: localDatabase(app),
    });
    const roles = deleteRoles.map(
      (role) =>
        new sst.Linkable(`${roleName(role)}Database`, {
          properties: localRoleDatabase(app, role),
        }),
    );
    return { database, deleteRoles: roles, migration: undefined };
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

  // To rotate a delete role's password, bump `rotation` and deploy.
  const roles = deleteRoles.map((role) => {
    const rolePassword = new random.RandomPassword(
      `${roleName(role)}DatabasePassword`,
      { length: 32, special: false, keepers: { rotation: "1" } },
    );
    return new sst.Linkable(`${roleName(role)}Database`, {
      properties: {
        host: cluster.host,
        port: cluster.port,
        database: cluster.database,
        user: role,
        password: rolePassword.result,
        ssl: true,
      },
    });
  });

  const migrator = new sst.aws.Function(`${name}Migrator`, {
    handler: `packages/${app}/db/migrator.handler`,
    vpc: network,
    timeout: "5 minutes",
    // The master user (the cluster), and the passwords `<app>_app` and any
    // delete roles get; for an App that publishes Events, the Bus its reseed
    // announces to; and any `links`, such as the FGA links its drain of the
    // tuple outbox writes through.
    link: [cluster, database, ...roles, ...(bus ? [bus] : []), ...links],
    environment: migratorEnvironment,
  });

  // Runs the migrator on every deploy, synchronously. If it throws, the
  // deploy fails here and the server isn't updated.
  const invocation = new aws.lambda.Invocation(`${name}Migration`, {
    functionName: migrator.name,
    input: JSON.stringify({}),
    triggers: { deploy: Date.now().toString() },
  });

  return {
    database,
    deleteRoles: roles,
    migration: latestMigration(invocation),
  };
}

/**
 * An App's `<App>OutboxSweep`: a `CronV2` on `outboxSweepSchedule` that
 * publishes whatever the App's writes left in its outbox, as `<app>_app`,
 * to `bus` (`handler`, `packages/<app>/db/sweep.handler`), and, linked to
 * `links` (the FGA links), whatever its tuple outbox holds to FGA. In the
 * stage's private network on deployed stages; under `sst dev` it runs on
 * the laptop against the local container.
 */
export function declareOutboxSweep(
  app: DatabaseApp,
  {
    database,
    bus,
    network,
    links = [],
  }: {
    database: sst.Linkable<object>;
    bus: sst.aws.Bus;
    network?: Network;
    links?: unknown[];
  },
) {
  const name = titleCase(app);
  return new sst.aws.CronV2(`${name}OutboxSweep`, {
    schedule: outboxSweepSchedule,
    function: {
      handler: `packages/${app}/db/sweep.handler`,
      vpc: network,
      link: [database, bus, ...links],
      // A paused cluster takes about 15 s to resume.
      timeout: "30 seconds",
      // Reads the Maintenance switch, to skip its runs (ADR 0048).
      permissions: maintenanceServer.permissions,
      environment: {
        ...maintenanceServer.environment,
        ...(network ? rdsCertificates : {}),
      },
    },
  });
}

/**
 * A receiving App's `<App>Subscriber` (`declareBusSubscriber`), applying
 * Events from `sources` to the App's Copies as `<app>_app` (`handler`,
 * `packages/<app>/db/subscriber.handler`). In the stage's private network on
 * deployed stages, with a 30 s timeout and no reserved concurrency. It takes
 * `migration` as `<APP>_DATABASE_MIGRATION`, so it updates only after the
 * App's migrations have run.
 *
 * Linked to `nudgeLinks` (a publisher's, from `infra/realtime.ts`) too, to
 * nudge the App's pages once a Copy has changed (ADR 0016): IoT's endpoint
 * is public, so on deployed stages the publish goes out through the
 * network's NAT instance.
 *
 * With `publishes`, it's linked to `bus` too, for the writes it makes to the
 * App's own records (Worker's and Account's, moving Owner emails on Settings'
 * `Email changed`, ADR 0031) to publish their Events, as the App's server
 * does, out through the NAT instance.
 *
 * Given `links` (Worker's FGA links), it's linked to those too, for the
 * tuples those writes leave in the tuple outbox (ADR 0034).
 *
 * With `failedEvents: false`, it has no `<App>FailedEvents`: an Event that
 * fails for good is dropped (Service's, ADR 0037).
 *
 * Given `detailTypes`, its rule takes only those of `sources`' Events
 * (Settings', which hears only `Email change requested`); given
 * `detailTypesOf`, only those of a source it names (Account's, which hears
 * Holidays' Country-year snapshots alone, ADR 0063); and given
 * `environment`, it has that too.
 *
 * Under `sst dev` the handler runs on the laptop against the local container.
 */
export function declareSubscriber(
  app: DatabaseApp,
  {
    database,
    bus,
    network,
    migration,
    sources,
    detailTypes,
    detailTypesOf,
    nudgeLinks,
    publishes = false,
    failedEvents,
    links = [],
    environment = {},
  }: {
    database: sst.Linkable<object>;
    bus: sst.aws.Bus;
    nudgeLinks: unknown[];
    network?: Network;
    migration?: $util.Input<string>;
    sources: string[];
    detailTypes?: string[];
    detailTypesOf?: Record<string, string[]>;
    publishes?: boolean;
    failedEvents?: boolean;
    links?: unknown[];
    environment?: Record<string, string>;
  },
) {
  return declareBusSubscriber(titleCase(app), {
    bus,
    sources,
    detailTypes,
    detailTypesOf,
    failedEvents,
    handler: `packages/${app}/db/subscriber.handler`,
    vpc: network,
    link: [database, ...nudgeLinks, ...(publishes ? [bus] : []), ...links],
    // A paused cluster takes about 15 s to resume.
    timeout: "30 seconds",
    environment: {
      ...environment,
      ...(network ? rdsCertificates : {}),
      ...(migration
        ? { [`${app.toUpperCase()}_DATABASE_MIGRATION`]: migration }
        : {}),
    },
  });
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
