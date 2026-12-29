import { impersonationEnvironment } from "@poc/auth/infra";
import {
  accountSource,
  entitiesSource,
  trackSource,
  workerSource,
} from "@poc/events";

import { authLinks } from "./auth";
import { bus } from "./bus";
import {
  declareAppDatabase,
  declareSubscriber,
  withRdsCertificates,
} from "./database";
import { devUrl, domain, hostUrl, shellUrl } from "./domain";
import { entities } from "./entities";
import { fgaLinks } from "./fga";
import { files } from "./files";
import { maintenanceServer } from "./maintenance";
import { nudgeLinks } from "./realtime";
import { time } from "./time";
import { network } from "./vpc";

const shell = shellUrl();
const url = hostUrl("home");

const { database, migration } = declareAppDatabase("home", network);

declareSubscriber("home", {
  database,
  bus,
  network,
  migration,
  nudgeLinks: nudgeLinks.publisher,
  sources: [workerSource, accountSource, entitiesSource, trackSource],
});

export const home = new sst.aws.React("Home", {
  path: "packages/home",
  // The Nudge links, for its pages to hear its Nudges. Entities', Time's
  // and Files' URLs, as the Shell has them, for its server to read from each
  // with its own credential (ADR 0107).
  link: [
    ...authLinks("home"),
    ...fgaLinks("home"),
    database,
    ...nudgeLinks.server,
    entities,
    time,
    files,
  ],
  domain: domain("home"),
  permissions: maintenanceServer.permissions,
  environment: {
    ...maintenanceServer.environment,
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
    // Waits for the migrator, and changes only with the schema, so the server
    // updates after its migrations and only when they change.
    ...(migration ? { HOME_DATABASE_MIGRATION: migration } : {}),
  },
  vpc: network,
  // A paused cluster takes about 15 s to resume.
  server: { timeout: "30 seconds" },
  transform: { server: withRdsCertificates },
  dev: { url: devUrl("home") },
});
