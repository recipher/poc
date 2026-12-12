import { impersonationEnvironment } from "@poc/auth/infra";
import {
  entitiesSource,
  holidaysDetailTypes,
  holidaysSource,
  settingsSource,
  workerSource,
} from "@poc/events";

import { authLinks } from "./auth";
import { bus } from "./bus";
import {
  declareAppDatabase,
  declareOutboxSweep,
  declareSubscriber,
  withRdsCertificates,
} from "./database";
import { devUrl, domain, hostUrl, shellUrl } from "./domain";
import { emailChangeEnvironment } from "./email-change";
import { fgaLinks } from "./fga";
import { maintenanceServer } from "./maintenance";
import { nudgeLinks } from "./realtime";
import { network } from "./vpc";

const shell = shellUrl();
const url = hostUrl("account");

/**
 * Account's FGA links: `Fga`, and `FgaWriter`, which its writes, subscriber,
 * sweep and migrator write its Accounts' tuples through (ADR 0034). None on
 * a stage without FGA.
 */
const fga = fgaLinks("account");

/**
 * Account's database: under `sst dev` only `AccountDatabase`, to the local
 * container; on deployed stages `AccountCluster`, `AccountDatabase` as
 * `account_app`, and `AccountMigrator`, run on every deploy, linked to the
 * Bus to publish what a reseed announces and to FGA to write what the tuple
 * outbox holds.
 */
const { database, migration } = declareAppDatabase("account", network, {
  bus,
  links: fga,
});

/**
 * `AccountSubscriber`: applies Worker's Events to Account's Copy of Workers,
 * Entities' to its Copy of each Account's Legal Entities (ADR 0044), and
 * Holidays' Country-year snapshots, `Holidays changed` and `Holidays
 * announced` alone, to its Copy of Holidays (ADR 0063), after Account's
 * migrations, with failures kept in `AccountFailedEvents`.
 * On Settings' `Email changed` it moves Accounts to their Owner's new email,
 * publishing their Events to the Bus and writing their tuples to FGA.
 */
declareSubscriber("account", {
  database,
  bus,
  network,
  migration,
  nudgeLinks: nudgeLinks.publisher,
  sources: [workerSource, entitiesSource, settingsSource, holidaysSource],
  detailTypesOf: {
    [holidaysSource]: [
      holidaysDetailTypes.holidaysChanged,
      holidaysDetailTypes.holidaysAnnounced,
    ],
  },
  publishes: true,
  links: fga,
});

/**
 * `AccountOutboxSweep`: publishes the Events Account's writes left in its
 * outbox, and writes the tuples left in its tuple outbox, daily while its
 * cluster can pause.
 */
declareOutboxSweep("account", { database, bus, network, links: fga });

export const account = new sst.aws.React("Account", {
  path: "packages/account",
  // The Bus, for its writes to publish their Events; the Nudge links,
  // for its pages to hear its Nudges; FGA, for starting an Impersonation and
  // its writes' tuples.
  link: [...authLinks("account"), ...fga, database, bus, ...nudgeLinks.server],
  domain: domain("account"),
  // Reads the Maintenance switch (ADR 0048).
  permissions: maintenanceServer.permissions,
  environment: {
    ...maintenanceServer.environment,
    // Impersonation (ADR 0015), honoured under `sst dev` only.
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    // Whether saving a changed Owner email asks New Owner or Same person
    // (ADR 0042).
    ...emailChangeEnvironment(),
    // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's
    // own, for signing in. Unset on deployed stages without a domain, which
    // have neither.
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
    // Waits for the migrator, and changes only with the schema, so the server
    // updates after its migrations and only when they change.
    ...(migration ? { ACCOUNT_DATABASE_MIGRATION: migration } : {}),
  },
  // In the stage's private network, to reach the cluster; out to Auth0 and
  // EventBridge through its NAT instance and to DynamoDB through its gateway
  // endpoint.
  // None under `sst dev`.
  vpc: network,
  // A paused cluster takes about 15 s to resume.
  server: { timeout: "30 seconds" },
  transform: { server: withRdsCertificates },
  dev: { url: devUrl("account") },
});
