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
  link: [
    ...authLinks("service"),
    ...fgaLinks("service"),
    database,
    ...serviceManagementLinks(),
  ],
  domain: domain("service"),
  permissions: maintenanceServer.permissions,
  environment: {
    ...maintenanceServer.environment,
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
    // Waits for the migrator, and changes only with the schema, so the server
    // updates after its migrations and only when they change.
    ...(migration ? { SERVICE_DATABASE_MIGRATION: migration } : {}),
  },
  vpc: network,
  // A paused cluster takes about 15 s to resume.
  server: { timeout: "30 seconds" },
  transform: { server: withRdsCertificates },
  dev: { url: devUrl("service") },
});
