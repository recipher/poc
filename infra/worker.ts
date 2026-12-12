import { impersonationEnvironment } from "@poc/auth/infra";
import { accountSource, entitiesSource, settingsSource } from "@poc/events";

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
const url = hostUrl("worker");

/**
 * Worker's FGA links: `Fga`, and `FgaWriter`, which its writes, subscriber,
 * sweep and migrator write its Workers' tuples through (ADR 0034). None on a
 * stage without FGA.
 */
const fga = fgaLinks("worker");

/**
 * Worker's database: under `sst dev` only `WorkerDatabase`, to the local
 * container; on deployed stages `WorkerCluster`, `WorkerDatabase` as
 * `worker_app`, and `WorkerMigrator`, run on every deploy, linked to the
 * Bus to publish what a reseed announces and to FGA to write what the tuple
 * outbox holds.
 */
const { database, migration } = declareAppDatabase("worker", network, {
  bus,
  links: fga,
});

/**
 * `WorkerSubscriber`: applies Account's Events to Worker's Copy of Accounts,
 * and Entities' to its Copies of Legal Entities and Pay groups (ADR 0061),
 * after Worker's migrations, with failures kept in `WorkerFailedEvents`, and
 * nudges Worker's pages when a Copy changed. On Settings' `Email changed`
 * it moves Workers to the new email, publishing their Events to the Bus and
 * writing their tuples to FGA.
 */
declareSubscriber("worker", {
  database,
  bus,
  network,
  migration,
  nudgeLinks: nudgeLinks.publisher,
  sources: [accountSource, entitiesSource, settingsSource],
  publishes: true,
  links: fga,
});

/**
 * `WorkerOutboxSweep`: publishes the Events Worker's writes left in its
 * outbox, and writes the tuples left in its tuple outbox, daily while its
 * cluster can pause.
 */
declareOutboxSweep("worker", { database, bus, network, links: fga });

export const worker = new sst.aws.React("Worker", {
  path: "packages/worker",
  // The Bus, for its writes to publish their Events; the Nudge links,
  // for its pages to hear its Nudges; FGA, for starting an Impersonation and
  // its writes' tuples.
  link: [...authLinks("worker"), ...fga, database, bus, ...nudgeLinks.server],
  domain: domain("worker"),
  // Reads the Maintenance switch (ADR 0048).
  permissions: maintenanceServer.permissions,
  environment: {
    ...maintenanceServer.environment,
    // Impersonation (ADR 0015), honoured under `sst dev` only.
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    // Whether saving a changed email asks New Owner or Same person (ADR
    // 0042).
    ...emailChangeEnvironment(),
    // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's
    // own, for signing in. Unset on deployed stages without a domain, which
    // have neither.
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
    // Waits for the migrator, and changes only with the schema, so the server
    // updates after its migrations and only when they change.
    ...(migration ? { WORKER_DATABASE_MIGRATION: migration } : {}),
  },
  // In the stage's private network, to reach the cluster; out to Auth0 and
  // EventBridge through its NAT instance and to DynamoDB through its gateway
  // endpoint.
  // None under `sst dev`.
  vpc: network,
  // A paused cluster takes about 15 s to resume.
  server: { timeout: "30 seconds" },
  transform: { server: withRdsCertificates },
  dev: { url: devUrl("worker") },
});
