import { render, screen } from "@testing-library/react";
import {
  impersonationContext,
  userContext,
} from "@poc/auth/react-router.server";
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
  vi,
} from "vitest";

import type { DB } from "../db/types";
import { settingsDataContext } from "./data/settings.server";
import App, { ErrorBoundary, Layout, loader, middleware } from "./root";
import Info, { loader as infoLoader } from "./routes/info";
import Settings, { meta } from "./routes/settings";
import { fakeAuth0Tenant } from "./test/auth0";

/**
 * The links the root reads when building Settings' data: `Auth0` and
 * `SettingsAuth` at a fake tenant, and `SettingsDatabase`, which
 * `beforeAll` points at this file's copy of the database. SST reads them
 * once, on first use, which importing the root does, so they're set first.
 */
vi.hoisted(() => {
  process.env.SST_RESOURCE_Auth0 = JSON.stringify({
    domain: "tenant.auth0.test",
    shellClientId: "shell-client",
  });
  process.env.SST_RESOURCE_SettingsAuth = JSON.stringify({
    clientId: "settings-client",
    clientSecret: "secret",
    cookieSecret: "cookie",
  });
  process.env.SST_RESOURCE_SettingsDatabase = JSON.stringify({});
});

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

const ada = {
  id: "auth0|ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
  roles: ["administrator"],
};

const bob = {
  id: "auth0|bob",
  name: "Bob Okafor",
  email: "bob@example.com",
  roles: [],
};

type User = typeof ada;

/** The page's Impersonation, as the auth middleware leaves it: offered. */
const impersonation = { offered: true };

/**
 * A request's context, as the auth middleware leaves it for `user` (the
 * Impersonated User during an Impersonation), and then the root's own
 * middleware after it.
 */
async function requestContext(
  user: User,
  state: { offered: boolean; impersonator?: User } = impersonation,
) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(impersonationContext, state);
  const url = new URL("https://settings.test/info");
  // The middleware after Isolation and sign-in, which the context stands
  // in for: the one that builds Settings' data.
  const withData = middleware[2];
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

async function load(user: User, cookie?: string) {
  return loader({
    request: new Request("https://settings.test/info", {
      headers: cookie ? { Cookie: cookie } : {},
    }),
    context: await requestContext(user),
    params: {},
  } as unknown as Parameters<typeof loader>[0]);
}

/** The root route around My Information, or a page that throws `thrown`. */
async function renderRoot({ user, thrown }: { user: User; thrown?: unknown }) {
  const context = await requestContext(user);
  const Stub = createRoutesStub(
    [
      {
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

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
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
    // And knows it's one, so it sends them no password link.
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

  it("gives the navigation and header's data in Isolation, with the page's Impersonation", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    expect((await load(bob, "sidebar_state=false")).isolation).toMatchObject({
      user: bob,
      roles: [],
      sidebarOpen: false,
      impersonation,
    });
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

  it("says a missing page couldn't be found", async () => {
    await renderRoot({ user: ada, thrown: data(null, { status: 404 }) });

    expect(await screen.findByRole("heading", { name: "404" })).toBeVisible();
    expect(
      screen.getByText("The requested page could not be found."),
    ).toBeVisible();
  });

  it("gives another error response's status text", async () => {
    await renderRoot({
      user: ada,
      thrown: new Response(null, { status: 403, statusText: "Forbidden" }),
    });

    expect(await screen.findByRole("heading", { name: "Error" })).toBeVisible();
    expect(screen.getByText("Forbidden")).toBeVisible();
  });

  it("shows a thrown error's message and stack on a dev server", async () => {
    await renderRoot({ user: ada, thrown: new Error("Something broke") });

    expect(await screen.findByRole("heading", { name: "Oops!" })).toBeVisible();
    expect(screen.getByText("Something broke")).toBeVisible();
    expect(screen.getByText(/at /, { selector: "code" })).toBeInTheDocument();
  });
});
