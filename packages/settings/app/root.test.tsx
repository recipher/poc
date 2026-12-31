import { render, screen } from "@testing-library/react";
import {
  impersonationContext,
  userContext,
} from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import { fakeAsker } from "@poc/fga/testing";
import {
  createRoutesStub,
  data,
  RouterContextProvider,
  useLoaderData,
} from "react-router";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { Resource } from "sst";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";

import type { DB } from "../db/types";
import { settingsDataContext } from "./data/settings.server";
import App, {
  ErrorBoundary,
  Layout,
  loader,
  middleware,
  shouldRevalidate,
} from "./root";

// The whole suite's Maintenance is planned (ADR 0054), and Settings', and
// Worker's, which Settings doesn't show. Read as Settings' sign-in is
// made, so set before.
const { planned } = vi.hoisted(() => {
  const planned = {
    suite: { at: "2030-06-01T18:00:00Z", message: "Upgrading Aurora." },
    apps: {
      settings: { at: "2030-05-01T09:00:00Z", until: "2030-05-01T10:00:00Z" },
      worker: { at: "2030-05-02T09:00:00Z" },
    },
  };
  process.env.POC_MAINTENANCE = JSON.stringify({ planned });
  return { planned };
});
import Info, { loader as infoLoader } from "./routes/info";
import Settings, { meta } from "./routes/settings";
import { fakeAuth0Tenant } from "./test/auth0";
import { fakeNovu } from "@poc/inbox/testing/novu";

/**
 * The links the root reads: `Auth0`, `SettingsAuth` and `SignOutRecord` at
 * a fake tenant, with the App's own URL, `SettingsDatabase`, which
 * `beforeAll` points at this file's copy of the database, and `Novu`, which
 * each test sets. Read as the modules load, so filled in before.
 */
const { resource } = vi.hoisted(() => {
  process.env.APP_URL = "https://settings.test";
  return {
    resource: {
      Auth0: { domain: "tenant.auth0.test", shellClientId: "shell-client" },
      SettingsAuth: {
        clientId: "settings-client",
        clientSecret: "secret",
        cookieSecret: "a-cookie-secret-that-is-long-enough-to-use",
      },
      SignOutRecord: { name: "sign-out-record" },
      SettingsDatabase: {},
      SettingsManagement: {
        domain: "tenant.auth0.test",
        clientId: "settings-management",
        clientSecret: "secret",
      },
    } as Record<string, unknown>,
  };
});

vi.mock("sst", () => ({ Resource: resource }));

const db = await testDb<DB>();

beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  // Before the root first makes its pool from it.
  Object.assign(Resource.SettingsDatabase, {
    ...appConnection("settings", database),
    ssl: false,
  });
});

const novuLink = {
  secretKey: "novu-secret",
  applicationIdentifier: "novu-app",
  apiUrl: "http://localhost:3000",
  socketUrl: "http://localhost:3002",
  email: true,
};

// HMAC-SHA256 of each email with "novu-secret", hex.
const adaHash =
  "30d9ddf8e15f493b94ae9322f76b2d99651d78e0065848778d00d7126dcd2cff";
const bobHash =
  "b602c4c21d3160aa8d78ac94db986678697bbb80623f08b97bab8472829fd5c1";

const ada = {
  id: "auth0|ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
};

const bob = {
  id: "auth0|bob",
  name: "Bob Okafor",
  email: "bob@example.com",
};

type User = typeof ada;

const asking: { unavailable: boolean; grants: Record<string, string[]> } = {
  unavailable: false,
  grants: {},
};

function askerFor(user: User) {
  return fakeAsker(
    user.id === ada.id
      ? { "app:holidays": ["can_view"], ...asking.grants }
      : {},
    { unavailable: asking.unavailable },
  );
}

const impersonation = { offered: true };

async function requestContext(
  user: User,
  state: { offered: boolean; impersonator?: User } = impersonation,
) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(impersonationContext, state);
  context.set(fgaContext, askerFor(user));
  const url = new URL("https://settings.test/info");
  const withData = middleware[3];
  await withData(
    {
      request: new Request(url),
      url,
      context,
      params: {},
    } as unknown as Parameters<typeof withData>[0],
    async () => new Response(null),
  );
  return context;
}

async function load(
  user: User,
  cookie?: string,
  state?: Parameters<typeof requestContext>[1],
) {
  return loader({
    request: new Request("https://settings.test/info", {
      headers: cookie ? { Cookie: cookie } : {},
    }),
    context: await requestContext(user, state),
    params: {},
  } as unknown as Parameters<typeof loader>[0]);
}

async function renderRoot({ user, thrown }: { user: User; thrown?: unknown }) {
  const context = await requestContext(user);
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => load(user),
        Component: function Root() {
          const loaderData = useLoaderData<typeof loader>();
          return (
            <Layout>
              <App {...({ loaderData } as Parameters<typeof App>[0])} />
            </Layout>
          );
        },
        ErrorBoundary,
        children: [
          {
            Component: Settings,
            meta,
            children: [
              {
                path: "info",
                Component: Info,
                loader: (args: Parameters<typeof infoLoader>[0]) => {
                  if (thrown !== undefined) throw thrown;
                  return infoLoader(args);
                },
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    context,
  );
  render(<Stub initialEntries={["/info"]} />, { container: document });
}

// ScrollRestoration scrolls, which jsdom doesn't implement.
beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

// Rendered on the client, the document's inline scripts make React warn, as
// does <Scripts />'s preload, whose href is empty without a build: the App
// renders them only on the server. Any other error still fails the test.
const documentWarning =
  /^(Encountered a script tag|An empty string \(""\) was passed to the %s attribute)/;
beforeEach(() => {
  const error = console.error;
  vi.spyOn(console, "error").mockImplementation((message, ...rest) => {
    if (!documentWarning.test(String(message))) error(message, ...rest);
  });
});

beforeEach(() => {
  resource.Novu = novuLink;
  asking.unavailable = false;
  asking.grants = {};
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the root middleware", () => {
  it("builds Settings' data for the signed-in User", async () => {
    const context = await requestContext(ada);

    expect(await context.get(settingsDataContext).me()).toEqual({
      name: "Ada Lovelace",
      email: "ada@example.com",
    });
  });

  it("builds it for the Impersonated User during an Impersonation", async () => {
    const context = await requestContext(bob, {
      offered: false,
      impersonator: ada,
    });

    expect(await context.get(settingsDataContext).me()).toEqual({
      name: "Bob Okafor",
      email: "bob@example.com",
    });
    expect(await context.get(settingsDataContext).sendPasswordLink()).toEqual({
      ok: false,
      failure: "impersonating",
    });
  });

  it("sends password links through the linked Auth0, as Settings' sign-in client, recording them in the linked database", async () => {
    const tenant = fakeAuth0Tenant({ domain: "tenant.auth0.test" });
    const context = await requestContext(ada);
    const settings = context.get(settingsDataContext);

    expect(await settings.sendPasswordLink()).toEqual({
      ok: true,
      value: { waitSeconds: 60 },
    });

    expect(tenant.passwordEmails).toEqual([
      expect.objectContaining({
        client_id: "settings-client",
        email: "ada@example.com",
      }),
    ]);
    expect(
      await db.selectFrom("passwordLinks").select("userId").execute(),
    ).toEqual([{ userId: "auth0|ada" }]);
  });

  it("offers the Email change only on a stage with a tenant of its own", async () => {
    const unsaid = await requestContext(ada);
    vi.stubEnv("SHARES_DEV_TENANT", "true");
    const devTenant = await requestContext(ada);
    vi.stubEnv("SHARES_DEV_TENANT", "false");
    const ownTenant = await requestContext(ada);

    expect(unsaid.get(settingsDataContext).emailChangeOff).toBe("devTenant");
    expect(devTenant.get(settingsDataContext).emailChangeOff).toBe("devTenant");
    expect(ownTenant.get(settingsDataContext).emailChangeOff).toBeUndefined();
  });

  it("doesn't offer it on a stage whose Novu doesn't send email, or without Novu", async () => {
    vi.stubEnv("SHARES_DEV_TENANT", "false");
    resource.Novu = { ...novuLink, email: false };
    const noEmail = await requestContext(ada);
    delete resource.Novu;
    const noNovu = await requestContext(ada);

    expect(noEmail.get(settingsDataContext).emailChangeOff).toBe("noEmail");
    expect(noNovu.get(settingsDataContext).emailChangeOff).toBe("noEmail");
  });

  it("offers it on the dev tenant to the Users POC_EMAIL_CHANGE_FOR lists, on a dev server", async () => {
    vi.stubEnv("SHARES_DEV_TENANT", "true");
    vi.stubEnv("POC_EMAIL_CHANGE_FOR", "someone@example.com, BOB@example.com");

    const listed = await requestContext(bob);
    const unlisted = await requestContext(ada);

    expect(listed.get(settingsDataContext).emailChangeOff).toBeUndefined();
    expect(unlisted.get(settingsDataContext).emailChangeOff).toBe("devTenant");
  });

  it("emails the Email change's link through the linked Novu, checking the email with the linked Management API, to the Shell's URL", async () => {
    vi.stubEnv("SHARES_DEV_TENANT", "false");
    vi.stubEnv("SHELL_URL", "https://platform.test");
    const novu = fakeNovu({
      apiUrl: novuLink.apiUrl,
      secretKey: novuLink.secretKey,
    });
    const tenant = fakeAuth0Tenant({ domain: "tenant.auth0.test" });
    const settings = (await requestContext(ada)).get(settingsDataContext);

    expect(
      await settings.startEmailChange("ada.new@example.com", {
        authTime: new Date(),
      }),
    ).toMatchObject({ ok: true });

    expect(tenant.requests).toEqual(["GET /api/v2/users-by-email"]);
    expect(novu.triggers).toEqual([
      expect.objectContaining({
        name: "email-change-confirmation",
        payload: expect.objectContaining({
          link: expect.stringMatching(
            /^https:\/\/platform\.test\/settings\/info\/confirm-email\?token=/,
          ),
        }),
      }),
    ]);
  });

  it("lists Connections only on a stage with the gateway's link", async () => {
    fakeAuth0Tenant({ domain: "tenant.auth0.test" });
    const without = await requestContext(ada);
    resource.Connections = {
      gateway: "https://mcp.example.com/mcp",
      externalAgents: [],
    };
    onTestFinished(() => void delete resource.Connections);
    const withGateway = await requestContext(ada);

    expect(await without.get(settingsDataContext).connections()).toEqual({
      ok: false,
      failure: "notAvailable",
    });
    expect(await withGateway.get(settingsDataContext).connections()).toEqual({
      ok: true,
      value: { gateway: "https://mcp.example.com/mcp", agents: [] },
    });
  });

  it("says whether an Impersonation is running, so the Impersonated User's sign-in stays theirs", async () => {
    const impersonated = await requestContext(bob, {
      offered: false,
      impersonator: ada,
    });
    const signedIn = await requestContext(ada);

    expect(impersonated.get(settingsDataContext).impersonating).toBe(true);
    expect(signedIn.get(settingsDataContext).impersonating).toBe(false);
  });
});

describe("the root loader", () => {
  it("gives the signed-in User, and no Isolation data when framed", async () => {
    const data = await load(ada);
    expect(data.user).toEqual(ada);
    expect(data.isolation).toBeUndefined();
  });

  it("gives the settings that open the User's Notifications, as the Inbox's layout does", async () => {
    expect((await load(ada)).notifications).toEqual({
      subscriberId: "ada@example.com",
      subscriberHash: adaHash,
      applicationIdentifier: "novu-app",
      apiUrl: "http://localhost:3000",
      socketUrl: "http://localhost:3002",
    });
  });

  it("never gives the browser Novu's secret key", async () => {
    expect(JSON.stringify(await load(ada))).not.toContain("novu-secret");
  });

  it("gives the Impersonated User's during an Impersonation", async () => {
    expect(
      (await load(bob, undefined, { offered: false, impersonator: ada }))
        .notifications,
    ).toMatchObject({
      subscriberId: "bob@example.com",
      subscriberHash: bobHash,
    });
  });

  it("gives none on a stage without Novu", async () => {
    delete resource.Novu;

    expect((await load(ada)).notifications).toBeUndefined();
  });

  it("says whether the stage sends email, as the linked Novu says", async () => {
    expect((await load(ada)).sendsEmail).toBe(true);
    resource.Novu = { ...novuLink, email: false };
    expect((await load(ada)).sendsEmail).toBe(false);
    delete resource.Novu;
    expect((await load(ada)).sendsEmail).toBe(false);
  });

  it("gives Auth0's sign-out, where the window goes once an Email change ends the Session", async () => {
    expect((await load(ada)).signOutUrl).toMatch(
      /^https:\/\/tenant\.auth0\.test\/oidc\/logout\?/,
    );
  });

  it("gives the gated Apps the User sees, for the Notification rows", async () => {
    expect((await load(ada)).visibleApps).toEqual(["holidays"]);
    expect((await load(bob)).visibleApps).toEqual([]);
  });

  it("gives that FGA is unavailable when it doesn't answer, and still loads", async () => {
    asking.unavailable = true;

    expect((await load(ada)).visibleApps).toBe("unavailable");
  });

  it.each([
    ["an Administrator", "platform:poc", "administrator"],
    ["an Account Owner", "app:account", "member"],
    ["a Workforce manager", "app:worker", "workforce_manager"],
    ["an HR manager", "app:worker", "hr_manager"],
    ["an HR team member", "app:worker", "hr_team_member"],
  ])(
    "gives that %s may decide some requests, for their Notification row",
    async (_who, object, relation) => {
      asking.grants = { [object]: [relation] };

      expect((await load(ada)).decidesRequests).toBe(true);
    },
  );

  it("gives that a plain Worker, a Payroll manager or an Account team member may decide none", async () => {
    asking.grants = {
      "app:worker": ["member", "can_view"],
      "app:time": ["can_view"],
      "app:entities": ["payroll_manager"],
      "app:account": ["account_member", "account_team_member"],
    };

    expect((await load(ada)).decidesRequests).toBe(false);
  });

  it("asks who may decide requests about the Impersonated User during an Impersonation", async () => {
    asking.grants = { "platform:poc": ["administrator"] };

    expect(
      (await load(bob, undefined, { offered: false, impersonator: ada }))
        .decidesRequests,
    ).toBe(false);
  });

  it("gives that they may decide none when FGA doesn't answer, and still loads", async () => {
    asking.grants = { "platform:poc": ["administrator"] };
    asking.unavailable = true;

    expect((await load(ada)).decidesRequests).toBe(false);
  });

  it("gives the navigation and Shell header's data in Isolation, with the Apps the User sees and the page's Impersonation", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    expect((await load(ada, "sidebar_state=false")).isolation).toMatchObject({
      user: ada,
      visibleApps: ["holidays"],
      sidebarOpen: false,
      impersonation,
    });
  });
});

describe("revalidating", () => {
  const args = (actionResult: unknown) =>
    ({ actionResult, defaultShouldRevalidate: true }) as Parameters<
      typeof shouldRevalidate
    >[0];

  it("reloads the User after an action, as usual", () => {
    expect(shouldRevalidate(args({ intent: "rename", ok: true }))).toBe(true);
  });

  it("doesn't once a confirmed Email change ends the Session", () => {
    expect(
      shouldRevalidate(
        args({ ok: true, to: "ada@new.test", sessionEnded: true }),
      ),
    ).toBe(false);
  });
});

describe("Planned Maintenance in the root loader", () => {
  it("gives the suite's and Settings' own in Isolation, for the banners", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    expect((await load(ada)).isolation?.planned).toEqual({
      suite: planned.suite,
      app: planned.apps.settings,
      now: expect.any(Number),
    });
  });

  it("gives none in Shell mode, where the Shell shows it", async () => {
    expect((await load(ada)).isolation?.planned).toBeUndefined();
  });
});

describe("the root route", () => {
  it("shows any User My Information, titled Settings, with the User for e2e", async () => {
    await renderRoot({ user: bob });

    expect(
      await screen.findByRole("heading", { name: "My Information" }),
    ).toBeVisible();
    expect(screen.getByText("bob@example.com")).toBeVisible();
    expect(screen.getByTestId("user")).toHaveTextContent("Bob Okafor");
    expect(document.title).toBe("Settings");
  });

  it("shows a missing page as the Not found status page, without a top bar", async () => {
    await renderRoot({ user: ada, thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Settings" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Not found")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Settings" }),
    ).toHaveAttribute("href", "/");
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  });

  it("shows a server error as the Something went wrong status page, without a top bar", async () => {
    await renderRoot({ user: ada, thrown: data(null, { status: 500 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Settings" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Settings" }),
    ).toHaveAttribute("href", "/");
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  });

  it("shows the status page inside the Isolation chrome in Isolation", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    await renderRoot({ user: ada, thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Settings" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Not found")).toBeInTheDocument();
    expect(screen.getByRole("banner")).toBeInTheDocument();
  });
});
