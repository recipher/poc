import { impersonationEnvironment } from "@poc/auth/infra";
import { accountSource, owningAppDetailTypes, workerSource } from "@poc/events";

import {
  authLinks,
  connectionsLinks,
  settingsManagementLinks,
  sharesDevTenant,
} from "./auth";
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
import { novuLinks } from "./novu";
import { network } from "./vpc";

const shell = shellUrl();
const url = hostUrl("settings");

const { database, migration } = declareAppDatabase("settings", network);

declareOutboxSweep("settings", { database, bus, network });

declareSubscriber("settings", {
  database,
  bus,
  network,
  migration,
  nudgeLinks: [],
  publishes: true,
  sources: [workerSource, accountSource],
  detailTypes: [owningAppDetailTypes.emailChangeRequested],
  links: [...settingsManagementLinks(), ...novuLinks()],
  environment: {
    ...emailChangeEnvironment(),
    ...(shell ? { SHELL_URL: shell } : {}),
  },
});

export const settings = new sst.aws.React("Settings", {
  path: "packages/settings",
  link: [
    ...authLinks("settings"),
    ...fgaLinks("settings"),
    ...settingsManagementLinks(),
    ...connectionsLinks(),
    database,
    bus,
    // Without the `Novu` link (a stage without Novu), the Notifications tab
    // says Notifications aren't set up here. Its `email` false (a stage
    // `infra/novu.ts` doesn't list as sending email), the Email column and
    // the Email change are disabled.
    ...novuLinks(),
  ],
  domain: domain("settings"),
  permissions: maintenanceServer.permissions,
  environment: {
    ...maintenanceServer.environment,
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    // Whether the stage signs in with the shared dev tenant, where the
    // Email change is off (ADR 0031): on every stage but `qa`.
    SHARES_DEV_TENANT: sharesDevTenant() ? "true" : "false",
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
    // Waits for the migrator, and changes only with the schema, so the server
    // updates after its migrations and only when they change.
    ...(migration ? { SETTINGS_DATABASE_MIGRATION: migration } : {}),
  },
  vpc: network,
  // A paused cluster takes about 15 s to resume.
  server: { timeout: "30 seconds" },
  transform: { server: withRdsCertificates },
  dev: { url: devUrl("settings") },
});
