// Settings: where a User changes what is theirs alone (ADRs 0031 and 0032).
// Its component, its sign-in client (which also asks Auth0 for password
// links), its `SettingsManagement` client (declared in `auth.ts`), the
// `Novu` link its root hashes the effective User's email with for the
// Notifications tab and the Email change emails its link through, its
// database and its outbox's sweep, and the `Bus` its confirmed Email change
// announces `Email changed` on, and the `Session ended` that ending the
// User's Session puts there for Service (ADR 0037). Its sign-in links
// include the sign-out record's writer, to end the Session of a User who
// confirms an Email change (`recordActions`). And `SettingsSubscriber`,
// which starts an Email change from Worker's and Account's `Email change
// requested`, or announces `Email change refused` (ADR 0042).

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

/**
 * Settings' database (ADR 0010): under `sst dev` only `SettingsDatabase`,
 * to the local container; on deployed stages `SettingsCluster`,
 * `SettingsDatabase` as `settings_app`, and `SettingsMigrator`, run on every
 * deploy. Its seed adds nothing, so the migrator announces nothing and has
 * no Bus.
 */
const { database, migration } = declareAppDatabase("settings", network);

/**
 * `SettingsOutboxSweep`: publishes the Events Settings' writes left in its
 * outbox, daily while its cluster can pause.
 */
declareOutboxSweep("settings", { database, bus, network });

/**
 * `SettingsSubscriber` (ADR 0042): on Worker's and Account's `Email change
 * requested`, and nothing else of theirs, starts an Email change for the
 * record's Owner as Settings' own form does, or refuses it, after
 * Settings' migrations, with failures kept in `SettingsFailedEvents`.
 * Linked to `SettingsManagement`, to find the User by email, Novu, to email
 * both addresses, with the Shell's URL the link goes to, and the Bus, to
 * publish the `Email change refused` its outbox holds for a request it
 * can't start; it nudges nobody. Off, logging and dropping each request,
 * where Worker and Account ask for none: it's given their
 * `EMAIL_CHANGE_OFFERED` (`email-change.ts`) and asks by their rule.
 */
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
    // Its writes drain the outbox to the Bus once they commit: `Email
    // changed`, from a confirmed Email change (ADR 0031).
    bus,
    // Without the `Novu` link (a stage without Novu), the Notifications tab
    // says Notifications aren't set up here. Its `email` false (a stage
    // `infra/novu.ts` doesn't list as sending email), the Email column and
    // the Email change are disabled.
    ...novuLinks(),
  ],
  domain: domain("settings"),
  // Reads the Maintenance switch (ADR 0048).
  permissions: maintenanceServer.permissions,
  environment: {
    ...maintenanceServer.environment,
    // Impersonation (ADR 0015), honoured under `sst dev` only.
    ...impersonationEnvironment({ dev: $dev, root: $cli.paths.root }),
    // Whether the stage signs in with the shared dev tenant, where the
    // Email change is off (ADR 0031): on every stage but `qa`.
    SHARES_DEV_TENANT: sharesDevTenant() ? "true" : "false",
    // The Shell's URL, for framing and as a sign-in `returnTo`, and the App's
    // own, for signing in. Unset on deployed stages without a domain, which
    // have neither.
    ...(shell && url ? { SHELL_URL: shell, APP_URL: url } : {}),
    // Waits for the migrator, and changes only with the schema, so the server
    // updates after its migrations and only when they change.
    ...(migration ? { SETTINGS_DATABASE_MIGRATION: migration } : {}),
  },
  // In the stage's private network, to reach the cluster; out to Auth0
  // through its NAT instance. None under `sst dev`.
  vpc: network,
  // A paused cluster takes about 15 s to resume.
  server: { timeout: "30 seconds" },
  transform: { server: withRdsCertificates },
  dev: { url: devUrl("settings") },
});
