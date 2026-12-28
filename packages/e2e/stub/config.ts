// What the suite's servers and the stub sign-in provider agree on: ports,
// URLs, the stub's Auth0 clients and its Users. Plain TypeScript Node runs
// directly, since the stub runs outside Playwright.

import { fileURLToPath } from "node:url";

import { metadataUrl } from "@poc/gateway/contract";
import { certificateFiles } from "@poc/stub/certificate";

/**
 * Each package's port for the suite: its own, 100 above the ports `infra/`
 * fixes for `sst dev`, so the suite can run while `npm run dev` is up.
 * Access's is 101 above, since the Isolated Worker came first at 5277, and
 * Service's 103, past the Isolated Access and the stub, the Inbox's 104,
 * past the Isolated Service, and Settings' 104, past the Isolated Inbox.
 */
export const ports = {
  shell: 5273,
  home: 5274,
  worker: 5275,
  account: 5276,
  access: 5278,
  service: 5281,
  inbox: 5283,
  settings: 5285,
} as const;

export type Package = keyof typeof ports;

export const packages = Object.keys(ports) as Package[];

/**
 * Each package's URL in the suite: its own hostname under `poc.localhost`,
 * as `sst dev` gives it, so each package gets only its own cookies.
 * Browsers resolve `*.localhost` themselves; Node can't, so the suite
 * waits on each server at plain `localhost` (`readyUrls`).
 */
export const urls = Object.fromEntries(
  packages.map((name) => [
    name,
    `http://${name === "shell" ? "platform" : name}.poc.localhost:${ports[name]}`,
  ]),
) as Record<Package, string>;

/** Where the suite waits for each package's server to come up. */
export const readyUrls = Object.fromEntries(
  packages.map((name) => [name, `http://localhost:${ports[name]}`]),
) as Record<Package, string>;

/**
 * A fifth server: the Worker in Isolation (`POC_ISOLATED=1`), with no Shell.
 * At the Worker's hostname, signing in as the Worker's client, on a port of
 * its own. Cookies ignore ports, so it shares the suite's Worker's Session.
 */
export const isolatedWorkerPort = 5277;
export const isolatedWorkerUrl = `http://worker.poc.localhost:${isolatedWorkerPort}`;
export const isolatedWorkerReadyUrl = `http://localhost:${isolatedWorkerPort}`;

/** Another: Access in Isolation, likewise at Access's hostname, as its client. */
export const isolatedAccessPort = 5279;
export const isolatedAccessUrl = `http://access.poc.localhost:${isolatedAccessPort}`;
// At a path its proxy leaves alone: anywhere else, Isolation redirects to
// its own hostname, which the readiness check follows and Node can't resolve.
export const isolatedAccessReadyUrl = `http://localhost:${isolatedAccessPort}/favicon.ico`;

/** And Service in Isolation, at Service's hostname, as its client. */
export const isolatedServicePort = 5282;
export const isolatedServiceUrl = `http://service.poc.localhost:${isolatedServicePort}`;
// At a static asset, as for Access: Isolation redirects its pages to its own
// hostname, which Node can't resolve.
export const isolatedServiceReadyUrl = `http://localhost:${isolatedServicePort}/favicon.ico`;

/** And the Inbox in Isolation, at the Inbox's hostname, as its client. */
export const isolatedInboxPort = 5284;
export const isolatedInboxUrl = `http://inbox.poc.localhost:${isolatedInboxPort}`;
// At a static asset, as for Access.
export const isolatedInboxReadyUrl = `http://localhost:${isolatedInboxPort}/favicon.ico`;

/** And Settings in Isolation, at Settings' hostname, as its client. */
export const isolatedSettingsPort = 5286;
export const isolatedSettingsUrl = `http://settings.poc.localhost:${isolatedSettingsPort}`;
// At a static asset, as for Access.
export const isolatedSettingsReadyUrl = `http://localhost:${isolatedSettingsPort}/favicon.ico`;

/**
 * Seven more for Maintenance (ADR 0048), the Shells, the Workers, Home and
 * the Isolated Account each with `POC_MAINTENANCE` set ({@link maintenance}), since a server reads it as it
 * starts: a Shell and the Worker it frames, with the Worker under
 * Maintenance; the Worker in Isolation, likewise; a Shell with the whole
 * suite under Maintenance; and the Account that first Shell frames, with
 * Planned Maintenance in that Shell's switch (ADR 0054), and Account in
 * Isolation with that switch, which shows the banners itself; and the Home
 * that first Shell frames, which shows what other Apps under Maintenance
 * own. Each at its package's hostname, so the Shells share the suite's Shell's Session.
 * They're waited on at a static asset, since every page of the Workers and
 * the suite's Shell is a 503.
 */
export const maintenancePorts = {
  shell: 5287,
  worker: 5288,
  isolatedWorker: 5289,
  suiteShell: 5290,
  account: 5291,
  isolatedAccount: 5292,
  home: 5295,
} as const;

export const maintenanceUrls = {
  shell: `http://platform.poc.localhost:${maintenancePorts.shell}`,
  worker: `http://worker.poc.localhost:${maintenancePorts.worker}`,
  isolatedWorker: `http://worker.poc.localhost:${maintenancePorts.isolatedWorker}`,
  suiteShell: `http://platform.poc.localhost:${maintenancePorts.suiteShell}`,
  account: `http://account.poc.localhost:${maintenancePorts.account}`,
  isolatedAccount: `http://account.poc.localhost:${maintenancePorts.isolatedAccount}`,
  home: `http://home.poc.localhost:${maintenancePorts.home}`,
} as const;

export const maintenanceReadyUrls = Object.fromEntries(
  Object.entries(maintenancePorts).map(([name, port]) => [
    name,
    `http://localhost:${port}/favicon.ico`,
  ]),
) as Record<keyof typeof maintenancePorts, string>;

const workerEntry = {
  since: "2026-12-10T09:00:00Z",
  until: "2099-01-01T12:00:00Z",
  message: "The Worker is moving to a new database.",
};

/**
 * The switch those servers get as `POC_MAINTENANCE`: the Worker's entry,
 * with an until and a message, beside the whole suite's Planned Maintenance
 * and Account's (ADR 0054); or the whole suite's entry, with neither. Home's
 * has every App whose records or answers it shows, for what it marks: more
 * than its Shell's, which frames an Account that's open.
 */
export const maintenance = {
  worker: {
    apps: { worker: workerEntry },
    planned: {
      suite: {
        at: "2099-01-01T18:00:00Z",
        until: "2099-01-01T20:00:00Z",
        message: "Upgrading Aurora.",
      },
      apps: {
        account: {
          at: "2099-01-01T09:00:00Z",
          message: "Moving Accounts to a new database.",
        },
      },
    },
  },
  suite: { suite: { since: "2026-12-10T09:00:00Z" } },
  home: {
    apps: {
      worker: workerEntry,
      time: {
        since: "2026-12-10T09:00:00Z",
        until: "2099-01-01T12:00:00Z",
        message: "Recounting every Balance.",
      },
      account: { since: "2026-12-10T09:00:00Z" },
      entities: { since: "2026-12-10T09:00:00Z" },
      files: { since: "2026-12-10T09:00:00Z" },
      track: { since: "2026-12-10T09:00:00Z" },
    },
  },
} as const;

/**
 * One more, standing in for Time, an External App the suite doesn't run
 * (`time-app.ts`): only its two tool endpoints, at Time's hostname, for the
 * Assistant's Proposals, and what Home reads of it. Waited on at its listing endpoint, whose refusal of
 * a request with no credential shows it's up.
 */
export const timePort = 5293;
export const timeUrl = `http://time.poc.localhost:${timePort}`;
/**
 * Where a test tells the stand-in Time to fail for a User (`time-app.ts`):
 * by `localhost`, as Node may not resolve `*.localhost`.
 */
export const timeTestUrl = `http://localhost:${timePort}/__test/home`;
export const timeReadyUrl = `http://localhost:${timePort}/tools`;

/**
 * And one standing in for Entities (`entities-app.ts`), likewise, in the same
 * process: only what Home reads of it. The Shell doesn't have its address, so
 * doesn't frame it.
 */
export const entitiesPort = 5296;
export const entitiesUrl = `http://entities.poc.localhost:${entitiesPort}`;

/**
 * And one standing in for Files (`files-app.ts`), as Entities' does, with
 * where a test tells it to fail for a User, as Time's.
 */
export const filesPort = 5297;
export const filesUrl = `http://files.poc.localhost:${filesPort}`;
export const filesTestUrl = `http://localhost:${filesPort}/__test/home`;

/**
 * And the MCP gateway (ADR 0101), as a stage runs it (`gateway.ts`). At plain
 * `localhost`, since an MCP client is Node here and can't resolve
 * `*.localhost`. Waited on at its metadata, which anyone may read.
 */
export const gatewayPort = 5294;
export const gatewayUrl = `http://localhost:${gatewayPort}/mcp`;
export const gatewayReadyUrl = metadataUrl(gatewayUrl);

/** The gateway's client at the stub, in the `GatewayAuth` link's shape. */
export const gatewayAuth = {
  clientId: "poc-e2e-gateway",
  clientSecret: "poc-e2e-gateway-secret",
  audience: "https://poc-e2e.localhost/tools",
};

/** The External agent the stub signs in, as Auth0 has Claude. */
export const externalAgent = {
  clientId: "https://claude.example.com/client",
  redirectUris: ["https://claude.example.com/callback"],
};

/** The stub sign-in provider, standing in for Auth0's domain. */
export const stubPort = 5280;
export const stubHost = `localhost:${stubPort}`;
export const stubUrl = `https://${stubHost}`;

/** Each package's Auth0 client at the stub, in `<Package>Auth`'s shape. */
export const clients = Object.fromEntries(
  packages.map((name) => [
    name,
    {
      clientId: `poc-e2e-${name}`,
      clientSecret: `poc-e2e-${name}-secret`,
      cookieSecret: `poc-e2e-${name}-cookie-secret-long-enough-to-encrypt`,
    },
  ]),
) as Record<
  Package,
  { clientId: string; clientSecret: string; cookieSecret: string }
>;

/** The `Auth0` link's properties: the stub's domain and the Shell's client. */
export const auth0 = {
  domain: stubHost,
  shellClientId: clients.shell.clientId,
};

/** The `SignOutRecord` link's table, which the stub keeps. */
export const signOutRecordName = "poc-e2e-SignOutRecord";

/**
 * Access's machine-to-machine client for the stub's fake Management API, in
 * the `AccessManagement` link's shape but for its `domain`, the stub's.
 */
export const managementClient = {
  clientId: "poc-e2e-access-management",
  clientSecret: "poc-e2e-access-management-secret",
};

/**
 * Settings' machine-to-machine client for the stub's fake Management API,
 * in the `SettingsManagement` link's shape but for its `domain`, the
 * stub's.
 */
export const settingsManagementClient = {
  clientId: "poc-e2e-settings-management",
  clientSecret: "poc-e2e-settings-management-secret",
};

/**
 * Service's machine-to-machine client for the stub's fake Management API,
 * in the `ServiceManagement` link's shape but for its `domain`, the stub's.
 */
export const serviceManagementClient = {
  clientId: "poc-e2e-service-management",
  clientSecret: "poc-e2e-service-management-secret",
};

/**
 * The stub's Users, who sign in without a password. FGA decides what each
 * may do (ADR 0036): global setup makes alice the `e2e` store's one
 * Administrator by tuple, and the seeded records' tuples decide the rest. tom (Tom Hughes) Owns the seeded Account Brightside
 * Homes, so sees Account and Worker; sanne (Sanne Visser) is a seeded
 * Worker, at Acme Construction, so sees Worker; lucy (Lucy Fraser) Owns
 * nothing, and no spec makes her an Owner, so sees neither. bob owns
 * nothing either, until `notifications.spec.ts`' Inbox tests make him an
 * Account's Owner: a spec counting on his seeing nothing should use lucy.
 * carol is the one `block.spec.ts` blocks, so no other spec signs her in.
 * dana and erin are `settings.spec.ts`'s, whose Notification preferences it
 * changes (dana's In-app, erin's Email), so no other spec tells them
 * anything. frank and gina are its throwaway Users for the Email change
 * (`emailChangeUsers`): frank starts one, and gina confirms one, which
 * changes her email at the stub until a test puts it back
 * (`/__test/reset-email`). So no other spec signs either in or makes either
 * an Owner. ivy is its third, for whom alice asks for an Email change from
 * an Account (ADR 0042), which ivy confirms: likewise hers alone. kit is
 * its fourth, whose Account alice gives a New Owner instead, so it's asked
 * who: likewise hers alone. lena is its fifth, for whom alice asks for an
 * Email change to bob's email, which Settings refuses: likewise hers alone.
 * nell is its sixth, a Worker of otto's Account, for whom otto, its Owner,
 * asks for an Email change from her Worker, which nell confirms: likewise
 * theirs alone. priya is the Owner of the seeded Accounts Acme Construction
 * and Granite & Co (Account’s seed), and the one User the suite may
 * impersonate (`impersonation.spec.ts`), so no other spec signs her in or
 * changes her Accounts. hana is `administrators.spec.ts`'s, the one User
 * a spec makes an Administrator, for a few seconds (and FGA's check cache
 * may say so for 10 s more), so no other spec signs her in. paula (Paula
 * Grant) and wendy (Wendy Cole) are Acme Construction's seeded Account
 * members (ADR 0062), its Payroll manager and its Workforce manager, so no
 * spec changes their memberships. quinn owns an Account
 * `account-members.spec.ts` makes, and adds and removes rhys as its member,
 * so no other spec signs either in. mei Owns the seeded Account Evergreen
 * Maintenance, and `home.spec.ts` gives her another and a Worker of her own,
 * so no other spec signs her in or changes her Accounts. callum (Callum
 * Reid) is a seeded Worker, at Brightside Homes, for whom `home.spec.ts` has
 * Time fail, so no other spec signs him in. nora (Nora Lind) can use
 * Files and nothing else, once `home.spec.ts` has made her a Payroll provider
 * member, and it has Files fail for her, so no other spec signs her in. Of these, Access's directory
 * (`stub/management.ts`) has only alice, bob, carol and hana.
 */
export const users = {
  alice: { name: "Alice Martin", email: "alice@example.com" },
  bob: { name: "Bob Okafor", email: "bob@example.com" },
  carol: { name: "Carol Diaz", email: "carol@example.com" },
  dana: { name: "Dana Reyes", email: "dana@example.com" },
  erin: { name: "Erin Walsh", email: "erin@example.com" },
  frank: { name: "Frank Moss", email: "frank@example.com" },
  gina: { name: "Gina Ford", email: "gina@example.com" },
  ivy: { name: "Ivy Lane", email: "ivy@example.com" },
  kit: { name: "Kit Moreno", email: "kit@example.com" },
  lena: { name: "Lena Brooks", email: "lena@example.com" },
  nell: { name: "Nell Hart", email: "nell@example.com" },
  otto: { name: "Otto Berg", email: "otto@example.com" },
  priya: { name: "Priya Shah", email: "priyashah@recipher.co.uk" },
  tom: { name: "Tom Hughes", email: "tomhughes@recipher.co.uk" },
  sanne: {
    name: "Sanne Visser",
    email: "sannevisser@recipher.co.uk",
  },
  lucy: { name: "Lucy Fraser", email: "lucyfraser@recipher.co.uk" },
  hana: { name: "Hana Sato", email: "hana@example.com" },
  paula: { name: "Paula Grant", email: "paulagrant@recipher.co.uk" },
  wendy: { name: "Wendy Cole", email: "wendycole@recipher.co.uk" },
  mei: { name: "Mei Tanaka", email: "meitanaka@recipher.co.uk" },
  callum: { name: "Callum Reid", email: "callumreid@recipher.co.uk" },
  nora: { name: "Nora Lind", email: "nora@bureau.test" },
  quinn: { name: "Quinn Reid", email: "quinn@quillco.test" },
  rhys: { name: "Rhys Owen", email: "rhys@quillco.test" },
} as const;

export type UserName = keyof typeof users;

/**
 * The stub's flag that turns the Email change on for these throwaway Users
 * (ADR 0031), whom no stage has records for: the suite signs in at the
 * stub, which, like a personal stage, stands for the shared dev tenant,
 * where the Email change is otherwise off. Settings', Worker's and
 * Account's servers, and Settings' subscriber, get it as
 * `POC_EMAIL_CHANGE_FOR` ({@link emailChangeFlag}), honoured only on a dev
 * server or outside Lambda: Worker and Account ask New Owner or Same person
 * (ADR 0042) when one of them owns the record, and Settings starts the
 * change they ask for.
 */
export const emailChangeUsers: readonly UserName[] = [
  "frank",
  "gina",
  "ivy",
  "kit",
  "lena",
  "nell",
];

/** {@link emailChangeUsers}, as `POC_EMAIL_CHANGE_FOR`. */
export function emailChangeFlag() {
  return {
    POC_EMAIL_CHANGE_FOR: emailChangeUsers
      .map((name) => users[name].email)
      .join(","),
  };
}

/**
 * The stub's self-signed certificate, made before the suite starts, in a
 * git-ignored folder.
 */
export const certificateDir = fileURLToPath(
  new URL("../.certificate/", import.meta.url),
);
export const { certificateFile, keyFile } = certificateFiles(certificateDir);

/**
 * A writing App's `Bus` link, and its EventBridge client pointed at the
 * stub, which answers `PutEvents` and hands each Event to its subscribers'
 * real handlers: for Worker's and Account's servers, and their forked
 * subscribers, which write on `Email changed`. Region and dummy credentials
 * come with `authLinks`, or `nudgeLinks.publisher` for a subscriber.
 */
export const busLinks = {
  SST_RESOURCE_Bus: JSON.stringify({
    name: "poc-e2e-Bus",
    arn: "arn:aws:events:eu-west-2:000000000000:event-bus/poc-e2e-Bus",
    type: "sst.aws.Bus",
  }),
  AWS_ENDPOINT_URL_EVENTBRIDGE: stubUrl,
};

/** The topic prefix the suite's Apps' Nudges go under, as `poc/<stage>`. */
export const nudgesTopicPrefix = "poc/e2e";

/**
 * The `Realtime` and `Nudges` links, at the stub's broker, as in
 * `infra/realtime.ts`: what publishers post to (the forked subscribers),
 * and, with `NudgesSecret`, what the Apps' servers mint tokens with and hand
 * browsers. The broker doesn't check tokens. With `AWS_REGION` and dummy
 * credentials, as IoT's client needs, trusting the stub's certificate.
 */
const publisher = {
  SST_RESOURCE_Realtime: JSON.stringify({
    endpoint: stubHost,
    authorizer: "poc-e2e-RealtimeAuthorizer",
    type: "sst.aws.Realtime",
  }),
  SST_RESOURCE_Nudges: JSON.stringify({
    topicPrefix: nudgesTopicPrefix,
    type: "sst.sst.Linkable",
  }),
  AWS_REGION: "eu-west-2",
  AWS_ACCESS_KEY_ID: "e2e",
  AWS_SECRET_ACCESS_KEY: "e2e",
  NODE_EXTRA_CA_CERTS: certificateFile,
};

export const nudgeLinks = {
  publisher,
  server: {
    ...publisher,
    SST_RESOURCE_NudgesSecret: JSON.stringify({
      secret: "e2e-nudges-secret",
      type: "sst.sst.Linkable",
    }),
  },
};
