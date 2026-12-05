import { appRole } from "@poc/db/local/constants";

import { authLinks } from "./auth";
import {
  clusterArgs,
  latestMigration,
  localDatabase,
  migratorEnvironment,
  withRdsCertificates,
} from "./database";
import { devUrl, domain, packageUrl, shellUrl } from "./domain";
import { vpc } from "./vpc";

const shell = shellUrl();
const url = packageUrl("home");

/**
 * Home's database on a deployed stage: `HomeCluster`, `HomeDatabase`
 * as `home_app`, and `HomeMigrator`, run on every deploy. `migration` is
 * the latest migration's name once the migrator has run.
 */
function declareDatabase(vpc: sst.aws.Vpc) {
  const cluster = new sst.aws.Aurora("HomeCluster", clusterArgs("home", vpc));

  // To rotate `home_app`'s password, bump `rotation` and deploy: the
  // migrator sets the new one before the server gets it.
  const password = new random.RandomPassword("HomeDatabasePassword", {
    length: 32,
    special: false,
    keepers: { rotation: "1" },
  });

  const database = new sst.Linkable("HomeDatabase", {
    properties: {
      host: cluster.host,
      port: cluster.port,
      database: cluster.database,
      user: appRole("home"),
      password: password.result,
      ssl: true,
    },
  });

  const migrator = new sst.aws.Function("HomeMigrator", {
    handler: "packages/home/db/migrator.handler",
    vpc,
    timeout: "5 minutes",
    // The master user (the cluster), and the password `home_app` gets.
    link: [cluster, database],
    environment: migratorEnvironment,
  });

  // Runs the migrator on every deploy, synchronously. If it throws, the
  // deploy fails here and the server isn't updated.
  const invocation = new aws.lambda.Invocation("HomeMigration", {
    functionName: migrator.name,
    input: JSON.stringify({}),
    triggers: { deploy: Date.now().toString() },
  });

  return { database, migration: latestMigration(invocation) };
}

/** Under `sst dev`, only `HomeDatabase`, to the local container. */
const { database, migration } = vpc
  ? declareDatabase(vpc)
  : {
      database: new sst.Linkable("HomeDatabase", {
        properties: localDatabase("home"),
      }),
      migration: undefined,
    };

export const home = new sst.aws.React("Home", {
  path: "packages/home",
  link: [...authLinks("home"), database],
  domain: domain("home"),
  environment: {
    // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's
    // own, for signing in. Unset on deployed stages without a domain, which
    // have neither.
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
    // Waits for the migrator, and changes only with the schema, so the server
    // updates after its migrations and only when they change.
    ...(migration ? { HOME_DATABASE_MIGRATION: migration } : {}),
  },
  // In the stage's VPC, to reach the cluster; out to Auth0 through its NAT
  // and to DynamoDB through its gateway endpoint. None under `sst dev`.
  vpc,
  // A paused cluster takes about 15 s to resume.
  server: { timeout: "30 seconds" },
  transform: { server: withRdsCertificates },
  dev: { url: devUrl("home") },
});
