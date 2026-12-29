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

const fga = fgaLinks("account");

const { database, migration } = declareAppDatabase("account", network, {
  bus,
  links: fga,
});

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

declareOutboxSweep("account", { database, bus, network, links: fga });

export const account = new sst.aws.React("Account", {
  path: "packages/account",
  link: [...authLinks("account"), ...fga, database, bus, ...nudgeLinks.server],
  domain: domain("account"),
  permissions: maintenanceServer.permissions,
  environment: {
    ...maintenanceServer.environment,
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    ...emailChangeEnvironment(),
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
    // Waits for the migrator, and changes only with the schema, so the server
    // updates after its migrations and only when they change.
    ...(migration ? { ACCOUNT_DATABASE_MIGRATION: migration } : {}),
  },
  vpc: network,
  // A paused cluster takes about 15 s to resume.
  server: { timeout: "30 seconds" },
  transform: { server: withRdsCertificates },
  dev: { url: devUrl("account") },
});
