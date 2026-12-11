// Service: where an Administrator keeps the platform and its Apps running.
// Its component, its sign-in client, its `ServiceManagement` client (declared
// in `auth.ts`), its database, `ServiceSubscriber`, which hears the Shell's
// Events, for the Trail, and `ServiceRetention`, which deletes Page views 90
// days on (ADR 0037).

import { impersonationEnvironment } from "@poc/auth/infra";
import { shellSource } from "@poc/events";
import { retentionRole } from "@poc/service/db/retention-role";

import { authLinks, serviceManagementLinks } from "./auth";
import { bus } from "./bus";
import {
  declareAppDatabase,
  declareSubscriber,
  rdsCertificates,
  withRdsCertificates,
} from "./database";
import { devUrl, domain, hostUrl, shellUrl } from "./domain";
import { fgaLinks } from "./fga";
import { maintenanceServer } from "./maintenance";
import { network } from "./vpc";

const shell = shellUrl();
const url = hostUrl("service");

/**
 * Service's database (ADR 0010): under `sst dev` only `ServiceDatabase` and
 * `ServiceRetentionDatabase`, to the local container; on deployed stages
 * `ServiceCluster`, `ServiceDatabase` as `service_app`,
 * `ServiceRetentionDatabase` as `service_retention`, which may only delete
 * Page views, and `ServiceMigrator`, run on every deploy, which sets both
 * roles' passwords. Its seed adds nothing, so the migrator has no Bus.
 */
const {
  database,
  deleteRoles: [retentionDatabase],
  migration,
} = declareAppDatabase("service", network, {
  deleteRoles: [retentionRole.role],
});

/**
 * `ServiceSubscriber`: applies the Shell's Events to Service's database,
 * after Service's migrations. Losing one is acceptable (ADR 0037), so it has
 * no `ServiceFailedEvents`: it has only the retries, which outlast a paused
 * cluster resuming, and nothing to nudge.
 */
declareSubscriber("service", {
  database,
  bus,
  network,
  migration,
  nudgeLinks: [],
  sources: [shellSource],
  failedEvents: false,
});

/**
 * `ServiceRetention`: deletes Page views received more than 90 days ago,
 * daily, as `service_retention`, on every deployed stage. Under `sst dev`
 * there's none: local and e2e databases are wiped by `db:reset` and each
 * e2e run. It takes `migration`, so it updates only after the migrator has
 * granted `service_retention` its role.
 */
if (network) {
  new sst.aws.CronV2("ServiceRetention", {
    schedule: "rate(1 day)",
    function: {
      handler: "packages/service/db/retention.handler",
      vpc: network,
      link: [retentionDatabase],
      // A paused cluster takes about 15 s to resume.
      timeout: "30 seconds",
      // Reads the Maintenance switch, to skip its runs (ADR 0048).
      permissions: maintenanceServer.permissions,
      environment: {
        ...maintenanceServer.environment,
        ...rdsCertificates,
        ...(migration ? { SERVICE_DATABASE_MIGRATION: migration } : {}),
      },
    },
  });
}

export const service = new sst.aws.React("Service", {
  path: "packages/service",
  // Its own Management API client, `ServiceManagement` (`read:users` only),
  // to name the Users on a Trail.
  link: [
    ...authLinks("service"),
    ...fgaLinks("service"),
    database,
    ...serviceManagementLinks(),
  ],
  domain: domain("service"),
  // Reads the Maintenance switch (ADR 0048).
  permissions: maintenanceServer.permissions,
  environment: {
    ...maintenanceServer.environment,
    // Impersonation (ADR 0015), honoured under `sst dev` only.
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's
    // own, for signing in. Unset on deployed stages without a domain, which
    // have neither.
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
    // Waits for the migrator, and changes only with the schema, so the server
    // updates after its migrations and only when they change.
    ...(migration ? { SERVICE_DATABASE_MIGRATION: migration } : {}),
  },
  // In the stage's private network, to reach the cluster; out to Auth0
  // through its NAT instance. None under `sst dev`.
  vpc: network,
  // A paused cluster takes about 15 s to resume.
  server: { timeout: "30 seconds" },
  transform: { server: withRdsCertificates },
  dev: { url: devUrl("service") },
});
