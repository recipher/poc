import { defineConfig, devices } from "@playwright/test";

import {
  auth0,
  busLinks,
  certificateFile,
  clients,
  emailChangeFlag,
  entitiesUrl,
  filesUrl,
  gatewayReadyUrl,
  gatewayUrl,
  isolatedAccessPort,
  isolatedAccessReadyUrl,
  isolatedAccessUrl,
  isolatedInboxPort,
  isolatedInboxReadyUrl,
  isolatedInboxUrl,
  isolatedServicePort,
  isolatedServiceReadyUrl,
  isolatedServiceUrl,
  isolatedSettingsPort,
  isolatedSettingsReadyUrl,
  isolatedSettingsUrl,
  isolatedWorkerPort,
  isolatedWorkerReadyUrl,
  isolatedWorkerUrl,
  maintenance,
  maintenancePorts,
  maintenanceReadyUrls,
  maintenanceUrls,
  managementClient,
  type Package,
  ports,
  readyUrls,
  nudgeLinks,
  serviceManagementClient,
  settingsManagementClient,
  signOutRecordName,
  stubHost,
  stubUrl,
  timeReadyUrl,
  timeUrl,
  urls,
} from "./stub/config.ts";
import { devPayrollUrl } from "../../infra/unmigrated.ts";
import { localAssistantEnvironment } from "../../infra/local-assistant.ts";
import { DYNAMODB_ENDPOINT } from "@poc/db/local/constants";
import type { GatewayEnvironment } from "@poc/gateway/stage";
import {
  credentialLink,
  credentialSignerLink,
  gatewayCredentialLink,
  gatewayCredentialSignerLinks,
  homeCredentialSignerLink,
} from "./stub/credential.ts";
import { databaseLink } from "./stub/databases.ts";
import { fgaLink, fgaWriterLink } from "./stub/fga.ts";
import { impersonationLinks } from "./stub/impersonation.ts";
import { novuLink } from "./stub/novu.ts";
import { slow } from "./tests/timeouts.ts";

export {
  isolatedAccessUrl,
  isolatedInboxUrl,
  isolatedServiceUrl,
  isolatedSettingsUrl,
  isolatedWorkerUrl,
  urls,
};

/** Stands in for an `sst.Linkable`'s link: `Resource.<Name>` reads this. */
function link(properties: object) {
  return JSON.stringify({ ...properties, type: "sst.sst.Linkable" });
}

/** Stands in for `sst dev`'s link to an app: `Resource.<Name>.url`. */
function resource(url: string) {
  return JSON.stringify({ url });
}

/**
 * A package's sign-in links, `Auth0`, `<Package>Auth` and `SignOutRecord`,
 * at the stub.
 */
function authLinks(name: Package) {
  const linkName = `${name[0].toUpperCase()}${name.slice(1)}Auth`;
  return {
    SST_RESOURCE_Auth0: link(auth0),
    [`SST_RESOURCE_${linkName}`]: link(clients[name]),
    SST_RESOURCE_SignOutRecord: JSON.stringify({
      name: signOutRecordName,
      type: "sst.aws.Dynamo",
    }),
    // The same DynamoDB client as on `qa`, at the stub, which ignores the
    // dummy credentials' signature.
    AWS_ENDPOINT_URL_DYNAMODB: stubUrl,
    AWS_REGION: "eu-west-2",
    AWS_ACCESS_KEY_ID: "e2e",
    AWS_SECRET_ACCESS_KEY: "e2e",
  };
}

/**
 * Access's link to the Management API, `AccessManagement`, at the stub's fake
 * one.
 */
const managementLinks = {
  SST_RESOURCE_AccessManagement: link({
    domain: stubHost,
    ...managementClient,
  }),
};

/**
 * What Settings' servers get for the Email change (ADR 0031): their link to
 * the Management API, `SettingsManagement`, at the stub's fake one, which
 * checks no other User has the new email; and the stub's flag that turns
 * the Email change on for its throwaway Users, since the stub stands for
 * the shared dev tenant, where it's otherwise off. The link goes to Novu,
 * which `novuLink()` gives them.
 */
const emailChangeLinks = {
  SST_RESOURCE_SettingsManagement: link({
    domain: stubHost,
    ...settingsManagementClient,
  }),
  ...emailChangeFlag(),
};

/**
 * Service's link to the Management API, `ServiceManagement`, at the stub's
 * fake one, which gives it a token with only `read:users`: Service names the
 * Users on a Trail through it.
 */
const serviceManagementLinks = {
  SST_RESOURCE_ServiceManagement: link({
    domain: stubHost,
    ...serviceManagementClient,
  }),
};

/**
 * The Apps whose writes publish Events: Settings' `Email changed`, from a
 * confirmed Email change, too, and the `Session ended` it puts on the Bus
 * when that ends the Session.
 */
const writers: readonly Package[] = ["worker", "account", "settings"];

/**
 * The React Router Apps. Access and the Inbox are Next.js Apps, with their
 * own command.
 */
const apps = ["home", "worker", "account", "service", "settings"] as const;

/**
 * How long the stub and each dev server may take to answer: Playwright's
 * default 60 s, which every server starting at once on CI's 4 vCPUs comes
 * close to.
 */
const serverTimeout = 60_000 * slow;

/** Starts a package's dev server on its port for the suite. */
function server(
  name: Package,
  env: Record<string, string>,
  {
    port = ports[name],
    url = readyUrls[name],
  }: { port?: number; url?: string } = {},
) {
  return {
    command:
      name === "access" || name === "inbox"
        ? `npx next dev --port ${port}`
        : `npx react-router dev --port ${port} --strictPort`,
    cwd: `../${name}`,
    url,
    // Only ever the suite's own servers, left up by an earlier run.
    reuseExistingServer: true,
    timeout: serverTimeout,
    // Trusts the stub's self-signed certificate. Impersonation is on in
    // every server, as under `sst dev` with `POC_IMPERSONATE` set.
    env: {
      NODE_EXTRA_CA_CERTS: certificateFile,
      ...impersonationLinks(),
      ...env,
    },
  };
}

/**
 * A React Router App's links and env, as `sst dev` gives them, framed by
 * the Shell at `shellUrl` at its own `appUrl`.
 */
function appEnv(
  app: (typeof apps)[number],
  { shellUrl = urls.shell, appUrl = urls[app] } = {},
) {
  return {
    SHELL_URL: shellUrl,
    APP_URL: appUrl,
    ...authLinks(app),
    // The database, and the stub's Realtime for their pages' Nudges.
    ...(app === "worker" || app === "account" || app === "home"
      ? { ...databaseLink(app), ...nudgeLinks.server }
      : {}),
    // Settings' database, for when Users last asked for a password link,
    // and Service's, for the Trail.
    ...(app === "settings" || app === "service" ? databaseLink(app) : {}),
    ...(app === "service" ? serviceManagementLinks : {}),
    ...(writers.includes(app) ? busLinks : {}),
    // Worker and Account write their records' tuples to the local
    // OpenFGA's e2e store.
    ...(app === "worker" || app === "account"
      ? { ...fgaLink(), ...fgaWriterLink() }
      : {}),
    // For the Notifications tab, and the Email change's link: the local
    // Novu's e2e organisation.
    ...(app === "settings" ? { ...novuLink(), ...emailChangeLinks } : {}),
    ...(app === "account" || app === "worker" ? emailChangeFlag() : {}),
    // Worker and Account check the credential the Shell signs for their
    // Tools (ADR 0091), and the gateway's (ADR 0101).
    ...(app === "worker" || app === "account"
      ? { ...credentialLink(), ...gatewayCredentialLink() }
      : {}),
    // Home reads Time, Entities and Files, at their stand-ins, with a credential it
    // signs itself (ADR 0107).
    ...(app === "home"
      ? {
          SST_RESOURCE_Time: resource(timeUrl),
          SST_RESOURCE_Entities: resource(entitiesUrl),
          SST_RESOURCE_Files: resource(filesUrl),
          ...homeCredentialSignerLink(),
        }
      : {}),
  };
}

/** The Shell's links and env, as `sst dev` gives them. */
const shellEnv = {
  SHELL_URL: urls.shell,
  SST_RESOURCE_Home: resource(urls.home),
  SST_RESOURCE_Worker: resource(urls.worker),
  SST_RESOURCE_Account: resource(urls.account),
  // Holidays, Entities, Time, Track and Files are External Apps, which the suite
  // doesn't run: with no URL, the Shell leaves them out, as on a stage
  // without a domain. Time's is its stand-in's (`stub/time-app.ts`), which
  // serves the Shell only its Tools, for the Assistant.
  SST_RESOURCE_Holidays: resource(""),
  SST_RESOURCE_Entities: resource(""),
  SST_RESOURCE_Time: resource(timeUrl),
  SST_RESOURCE_Track: resource(""),
  SST_RESOURCE_Files: resource(""),
  SST_RESOURCE_Access: resource(urls.access),
  SST_RESOURCE_Service: resource(urls.service),
  SST_RESOURCE_Inbox: resource(urls.inbox),
  SST_RESOURCE_Settings: resource(urls.settings),
  // Payroll, an Unmigrated Application, at its address under `sst dev`.
  // The suite never follows it, so Payroll needn't be running.
  SST_RESOURCE_Payroll: link({ url: devPayrollUrl }),
  ...authLinks("shell"),
  // For the bell: the local Novu's e2e organisation.
  ...novuLink(),
  // The stub's Bus, for its Page views and the `Session ended` a
  // sign-out puts there (ADR 0037).
  ...busLinks,
  // The Assistant, on the suite's own table in DynamoDB Local, made on
  // first use, and the fake model, slow enough to watch it stream.
  ...localAssistantEnvironment("poc-e2e-Assistant", { fakeDelayMs: 150 }),
  // The key it signs each tool call's credential with (ADR 0091).
  ...credentialSignerLink(),
};

/**
 * The stand-ins' env: the stub's certificate to trust, and the stub
 * as DynamoDB, where they read the sign-out record when they check
 * a credential.
 */
const standInEnv = (() => {
  const {
    AWS_ENDPOINT_URL_DYNAMODB,
    AWS_REGION,
    AWS_ACCESS_KEY_ID,
    AWS_SECRET_ACCESS_KEY,
  } = authLinks("shell");
  return {
    NODE_EXTRA_CA_CERTS: certificateFile,
    AWS_ENDPOINT_URL_DYNAMODB,
    AWS_REGION,
    AWS_ACCESS_KEY_ID,
    AWS_SECRET_ACCESS_KEY,
  };
})();

/**
 * The MCP gateway's links and env, as `qa` gives them. The stand-in Time has
 * no link to check its credential by, as an External App that hasn't
 * re-vendored doesn't.
 */
const gatewayEnv = {
  GATEWAY_URL: gatewayUrl,
  SHELL_URL: urls.shell,
  APP_URLS: JSON.stringify({
    worker: urls.worker,
    account: urls.account,
    time: timeUrl,
  }),
  // Made in DynamoDB Local on the first call.
  GATEWAY_CALLS_TABLE: "poc-e2e-GatewayCalls",
  GATEWAY_DYNAMODB_ENDPOINT: DYNAMODB_ENDPOINT,
  NODE_EXTRA_CA_CERTS: certificateFile,
  SST_RESOURCE_Auth0: link(auth0),
  ...gatewayCredentialSignerLinks(),
  ...fgaLink(),
} satisfies GatewayEnvironment & Record<string, string>;

/**
 * The servers for Maintenance (ADR 0048), the Shells and Workers with
 * `POC_MAINTENANCE` set: a Shell framing a Worker under Maintenance and an
 * Account with Planned Maintenance (ADR 0054), that Worker, the Worker in
 * Isolation under Maintenance, a Shell with the whole suite under
 * Maintenance, and that Account, in Shell mode, which leaves its banner to
 * the Shell; then Account in Isolation with the same switch, which shows
 * the banners itself; and the Home the first Shell frames, with a switch of
 * its own. The Workers need no database: nothing gets past the
 * switch.
 */
const maintenanceServers = [
  server(
    "shell",
    {
      ...shellEnv,
      // Its own origin, so the Assistant's routes take its panel's posts.
      SHELL_URL: maintenanceUrls.shell,
      SST_RESOURCE_Home: resource(maintenanceUrls.home),
      SST_RESOURCE_Worker: resource(maintenanceUrls.worker),
      SST_RESOURCE_Account: resource(maintenanceUrls.account),
      POC_MAINTENANCE: JSON.stringify(maintenance.worker),
    },
    { port: maintenancePorts.shell, url: maintenanceReadyUrls.shell },
  ),
  server(
    "worker",
    {
      SHELL_URL: maintenanceUrls.shell,
      APP_URL: maintenanceUrls.worker,
      ...authLinks("worker"),
      POC_MAINTENANCE: JSON.stringify(maintenance.worker),
    },
    { port: maintenancePorts.worker, url: maintenanceReadyUrls.worker },
  ),
  server(
    "worker",
    {
      POC_ISOLATED: "1",
      APP_URL: maintenanceUrls.isolatedWorker,
      ...authLinks("worker"),
      POC_MAINTENANCE: JSON.stringify(maintenance.worker),
    },
    {
      port: maintenancePorts.isolatedWorker,
      url: maintenanceReadyUrls.isolatedWorker,
    },
  ),
  server(
    "shell",
    {
      ...shellEnv,
      SHELL_URL: maintenanceUrls.suiteShell,
      POC_MAINTENANCE: JSON.stringify(maintenance.suite),
    },
    { port: maintenancePorts.suiteShell, url: maintenanceReadyUrls.suiteShell },
  ),
  server(
    "account",
    appEnv("account", {
      shellUrl: maintenanceUrls.shell,
      appUrl: maintenanceUrls.account,
    }),
    { port: maintenancePorts.account, url: maintenanceReadyUrls.account },
  ),
  server(
    "account",
    {
      ...appEnv("account", { appUrl: maintenanceUrls.isolatedAccount }),
      POC_ISOLATED: "1",
      POC_MAINTENANCE: JSON.stringify(maintenance.worker),
    },
    {
      port: maintenancePorts.isolatedAccount,
      url: maintenanceReadyUrls.isolatedAccount,
    },
  ),
  server(
    "home",
    {
      ...appEnv("home", {
        shellUrl: maintenanceUrls.shell,
        appUrl: maintenanceUrls.home,
      }),
      POC_MAINTENANCE: JSON.stringify(maintenance.home),
    },
    { port: maintenancePorts.home, url: maintenanceReadyUrls.home },
  ),
];

/**
 * Starts the eight dev servers on the suite's own ports, wired as `sst dev`
 * would wire them, five more for the Worker, Access, Service, the Inbox and
 * Settings in Isolation, seven for Maintenance, the stand-ins for Time and
 * Entities, the MCP gateway, and the
 * stub sign-in provider standing in for Auth0, with no AWS involved. `npm run e2e` makes
 * the stub's certificate first.
 */
export default defineConfig({
  testDir: "tests",
  // Recreates each App's e2e database. Playwright starts the servers first,
  // but they connect only when a page reads data.
  globalSetup: "./global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // A test that fails is run once more, so one flake doesn't fail the run;
  // one that then passes is reported as flaky, by name, in the summary.
  retries: 1,
  // Playwright's default 30 s, and the waits below, doubled on CI
  // (tests/timeouts.ts).
  timeout: 30_000 * slow,
  reporter: "list",
  // The stub's certificate is self-signed. Every failed attempt keeps its
  // trace, a flaky test's first one too, which is the one that explains it.
  use: { trace: "retain-on-failure", ignoreHTTPSErrors: true },
  // The Apps run as dev servers, which serve each page as hundreds of
  // modules, and a framed page loads a Shell and an App (and a Bridge, at
  // an Own URL) afresh: on a busy machine a frame can take more than
  // Playwright's default 5 s to show.
  expect: { timeout: 10_000 * slow },
  projects: [
    {
      name: "chromium",
      testIgnore: /\.webkit\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"] },
    },
    // Firefox's rules on cookies after a cross-site redirect into a frame,
    // which Chromium doesn't share: sign-in only.
    {
      name: "firefox",
      testMatch: /\/(app-sign-in|sign-in-fallback)\.spec\.ts$/,
      use: { ...devices["Desktop Firefox"] },
    },
    // Safari's rules on framed cookies, which Chromium doesn't share.
    {
      name: "webkit",
      testMatch: /\.webkit\.spec\.ts$/,
      use: { ...devices["Desktop Safari"] },
    },
  ],
  webServer: [
    {
      command: "node stub/server.ts",
      url: `${stubUrl}/.well-known/openid-configuration`,
      ignoreHTTPSErrors: true,
      reuseExistingServer: true,
      timeout: serverTimeout,
    },
    {
      command: "node stub/stand-ins.ts",
      url: timeReadyUrl,
      reuseExistingServer: true,
      timeout: serverTimeout,
      env: standInEnv,
    },
    {
      command: "node stub/gateway.ts",
      url: gatewayReadyUrl,
      reuseExistingServer: true,
      timeout: serverTimeout,
      env: gatewayEnv,
    },
    server("shell", shellEnv),
    ...apps.map((app) => server(app, appEnv(app))),
    // Access gets its own `distDir`, since a `next dev` locks the one it
    // uses, and `sst dev`'s may be running in the same package.
    server("access", {
      SHELL_URL: urls.shell,
      APP_URL: urls.access,
      NEXT_DIST_DIR: ".next-e2e",
      ...authLinks("access"),
      ...managementLinks,
      // FGA, which decides who may use Access, and its writer, for the
      // Administrator switch: the local e2e store.
      ...fgaLink(),
      ...fgaWriterLink(),
    }),
    // The Inbox likewise, with the local Novu's e2e organisation, as the
    // Shell's bell has.
    server("inbox", {
      SHELL_URL: urls.shell,
      APP_URL: urls.inbox,
      NEXT_DIST_DIR: ".next-e2e",
      ...authLinks("inbox"),
      ...novuLink(),
    }),
    // As `dev:isolated` runs it. `SHELL_URL` is set, as `sst shell` may set
    // it too, to show that Isolation wins.
    server(
      "worker",
      {
        POC_ISOLATED: "1",
        SHELL_URL: urls.shell,
        APP_URL: isolatedWorkerUrl,
        ...authLinks("worker"),
        ...databaseLink("worker"),
        ...busLinks,
        ...nudgeLinks.server,
        ...fgaLink(),
        ...fgaWriterLink(),
      },
      { port: isolatedWorkerPort, url: isolatedWorkerReadyUrl },
    ),
    // As Access's `dev:isolated` runs it, likewise, with a `distDir` of its
    // own beside the suite's other Access.
    server(
      "access",
      {
        POC_ISOLATED: "1",
        SHELL_URL: urls.shell,
        APP_URL: isolatedAccessUrl,
        NEXT_DIST_DIR: ".next-e2e-isolated",
        ...authLinks("access"),
        ...managementLinks,
        ...fgaLink(),
        ...fgaWriterLink(),
      },
      { port: isolatedAccessPort, url: isolatedAccessReadyUrl },
    ),
    // As Service's `dev:isolated` runs it, likewise.
    server(
      "service",
      {
        POC_ISOLATED: "1",
        SHELL_URL: urls.shell,
        APP_URL: isolatedServiceUrl,
        ...authLinks("service"),
        ...databaseLink("service"),
        ...serviceManagementLinks,
      },
      { port: isolatedServicePort, url: isolatedServiceReadyUrl },
    ),
    // As Settings' `dev:isolated` runs it, likewise, its Notifications tab
    // on the local Novu.
    server(
      "settings",
      {
        POC_ISOLATED: "1",
        SHELL_URL: urls.shell,
        APP_URL: isolatedSettingsUrl,
        ...authLinks("settings"),
        ...databaseLink("settings"),
        ...busLinks,
        ...novuLink(),
        ...emailChangeLinks,
      },
      { port: isolatedSettingsPort, url: isolatedSettingsReadyUrl },
    ),
    // As the Inbox's `dev:isolated` runs it, likewise, its pages still on
    // the local Novu.
    server(
      "inbox",
      {
        POC_ISOLATED: "1",
        SHELL_URL: urls.shell,
        APP_URL: isolatedInboxUrl,
        NEXT_DIST_DIR: ".next-e2e-isolated",
        ...authLinks("inbox"),
        ...novuLink(),
      },
      { port: isolatedInboxPort, url: isolatedInboxReadyUrl },
    ),
    ...maintenanceServers,
  ],
});
