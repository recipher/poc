import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  impersonationContext,
  userContext,
} from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import { type FakeAsker, fakeAsker } from "@poc/fga/testing";
import { aNotification, fakeNotifications } from "@poc/notifications/testing";
import {
  createRoutesStub,
  data,
  RouterContextProvider,
  useLoaderData,
  useLocation,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App, { ErrorBoundary, Layout, loader, middleware } from "./root";

// Service under Maintenance, which Ada doesn't see unless a test says so,
// and Payroll, an Unmigrated Application, which Maintenance leaves alone.
// The whole suite's Maintenance is planned (ADR 0054), and Worker's.
// Read as the Shell's sign-in is made, so set before.
const { planned } = vi.hoisted(() => {
  const planned = {
    suite: {
      at: "2030-06-01T18:00:00Z",
      until: "2030-06-01T20:00:00Z",
      message: "Upgrading Aurora.",
    },
    apps: { worker: { at: "2030-05-01T09:00:00Z" } },
  };
  process.env.POC_MAINTENANCE = JSON.stringify({
    apps: {
      service: { since: "2026-12-10T09:00:00Z" },
      payroll: { since: "2026-12-10T09:00:00Z" },
    },
    planned,
  });
  return { planned };
});

const { resource, novu } = vi.hoisted(() => ({
  // Read as the modules load, so filled in before.
  resource: {
    Home: { url: "https://poc-home.example" },
    Worker: { url: "https://poc-worker.example" },
    Account: { url: "https://poc-account.example/" },
    Holidays: { url: "https://poc-holidays.example" },
    Entities: { url: "https://poc-entities.example" },
    Time: { url: "https://poc-time.example" },
    Track: { url: "https://poc-track.example" },
    Files: { url: "https://poc-files.example" },
    Access: { url: "https://poc-access.example" },
    Service: { url: "https://poc-service.example" },
    Inbox: { url: "https://poc-inbox.example" },
    Settings: { url: "https://poc-settings.example" },
    Payroll: { url: "https://payroll.example" },
  } as Record<string, unknown>,
  novu: {
    fake: undefined as
      | ReturnType<
          typeof import("@poc/notifications/testing").fakeNotifications
        >
      | undefined,
    opened: [] as unknown[],
  },
}));

vi.mock("sst", () => ({ Resource: resource }));

// The User's Notifications, in memory rather than on Novu.
vi.mock("@poc/notifications/novu", () => ({
  openNotifications: (settings: unknown) => {
    novu.opened.push(settings);
    if (!novu.fake) throw new Error("no fake Notifications");
    return novu.fake.client;
  },
}));

const novuLink = {
  secretKey: "novu-secret",
  applicationIdentifier: "novu-app",
  apiUrl: "http://localhost:3000",
  socketUrl: "http://localhost:3002",
};

// HMAC-SHA256 of each email with "novu-secret", hex.
const adaHash =
  "30d9ddf8e15f493b94ae9322f76b2d99651d78e0065848778d00d7126dcd2cff";
const bobHash =
  "b602c4c21d3160aa8d78ac94db986678697bbb80623f08b97bab8472829fd5c1";

const user = {
  id: "auth0|ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
};

/** What FGA says of Ada, an Account Owner: she sees Worker and Account. */
const accountOwner = () =>
  fakeAsker({ "app:worker": ["can_view"], "app:account": ["can_view"] });

/**
 * A request's context, as the root middleware leaves it, asking FGA
 * through `fga`.
 */
function requestContext(
  signedIn: typeof user = user,
  fga: FakeAsker = accountOwner(),
) {
  const context = new RouterContextProvider();
  context.set(userContext, signedIn);
  context.set(fgaContext, fga);
  return context;
}

function load(
  url: string,
  headers: Record<string, string> = {},
  signedIn: typeof user = user,
  fga?: FakeAsker,
) {
  return loader({
    request: new Request(url, { headers }),
    context: requestContext(signedIn, fga),
    params: {},
  } as unknown as Parameters<typeof loader>[0]);
}

/** Where an App's frame would be: the Shell URL it's at. */
function AppAt() {
  const location = useLocation();
  return <p>At {location.pathname + location.search}</p>;
}

/** The root route, around one page that renders or throws `thrown`. */
function renderRoot({
  thrown,
  url = "https://poc.example/",
  fga,
}: { thrown?: unknown; url?: string; fga?: FakeAsker } = {}) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => load(url, {}, user, fga),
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
            index: true,
            Component: () => <p>The page</p>,
            loader: () => {
              if (thrown !== undefined) throw thrown;
              return null;
            },
          },
          { path: ":app/*", Component: AppAt },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub initialEntries={[new URL(url).pathname]} />, {
    container: document,
  });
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
  novu.fake = fakeNotifications();
  novu.opened = [];
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the root middleware", () => {
  it("lets only the Shell and the Apps' Bridges frame it", async () => {
    const [frameAncestors] = middleware;
    const response = (await frameAncestors(
      {} as Parameters<typeof frameAncestors>[0],
      async () => new Response("page"),
    )) as Response;

    expect(response.headers.get("Content-Security-Policy")).toBe(
      "frame-ancestors 'self' https://poc-home.example https://poc-worker.example https://poc-time.example https://poc-account.example https://poc-files.example https://poc-holidays.example https://poc-entities.example https://poc-track.example https://poc-access.example https://poc-service.example https://poc-inbox.example https://poc-settings.example",
    );
  });

  it("leaves out an External App with no URL, on a stage without a domain", async () => {
    const holidays = resource.Holidays;
    resource.Holidays = {};
    try {
      const [frameAncestors] = middleware;
      const response = (await frameAncestors(
        {} as Parameters<typeof frameAncestors>[0],
        async () => new Response("page"),
      )) as Response;

      expect(response.headers.get("Content-Security-Policy")).toBe(
        "frame-ancestors 'self' https://poc-home.example https://poc-worker.example https://poc-time.example https://poc-account.example https://poc-files.example https://poc-entities.example https://poc-track.example https://poc-access.example https://poc-service.example https://poc-inbox.example https://poc-settings.example",
      );
    } finally {
      resource.Holidays = holidays;
    }
  });
});

describe("the root loader", () => {
  it("gives the User, their Notifications' settings, and the sidebar and theme their cookies keep", async () => {
    expect(
      await load("https://poc.example/", {
        Cookie: "sidebar_state=false; theme=dark",
      }),
    ).toEqual({
      sidebarOpen: false,
      theme: "dark",
      shellUrl: undefined,
      user,
      visibleApps: ["worker", "account"],
      impersonation: { offered: false },
      notifications: {
        subscriberId: "ada@example.com",
        subscriberHash: adaHash,
        applicationIdentifier: "novu-app",
        apiUrl: "http://localhost:3000",
        socketUrl: "http://localhost:3002",
      },
      // Each Unmigrated Application's address on this stage, from its link.
      unmigratedHrefs: { payroll: "https://payroll.example" },
      // The Apps under Maintenance, for the sidebar to mark.
      maintenance: ["service"],
      // What's planned, for the banner, as of when it rendered.
      planned,
      now: expect.any(Number),
    });
  });

  it("gives that FGA is unavailable when it doesn't answer, and still loads", async () => {
    const data = await load(
      "https://poc.example/",
      {},
      user,
      fakeAsker({}, { unavailable: true }),
    );

    expect(data.visibleApps).toBe("unavailable");
  });

  it("never gives the browser Novu's secret key", async () => {
    expect(JSON.stringify(await load("https://poc.example/"))).not.toContain(
      "novu-secret",
    );
  });

  it("gives the page's Impersonation, as the auth middleware left it", async () => {
    const impersonation = { offered: false, impersonator: user };
    const context = requestContext();
    context.set(impersonationContext, impersonation);

    expect(
      (
        await loader({
          request: new Request("https://poc.example/"),
          context,
          params: {},
        } as unknown as Parameters<typeof loader>[0])
      ).impersonation,
    ).toEqual(impersonation);
  });

  it("opens the Impersonated User's Notifications, by their email, while impersonating", async () => {
    const bob = {
      id: "auth0|bob",
      name: "Bob Okafor",
      email: "Bob@Example.com",
    };
    const context = requestContext(bob);
    context.set(impersonationContext, { offered: false, impersonator: user });

    expect(
      (
        await loader({
          request: new Request("https://poc.example/"),
          context,
          params: {},
        } as unknown as Parameters<typeof loader>[0])
      ).notifications,
    ).toMatchObject({
      subscriberId: "bob@example.com",
      subscriberHash: bobHash,
    });
  });

  it("gives no Notifications to a User without an email", async () => {
    expect(
      (await load("https://poc.example/", {}, { ...user, email: "" }))
        .notifications,
    ).toBeUndefined();
  });

  it("gives no Notifications on a stage without Novu", async () => {
    delete resource.Novu;

    expect((await load("https://poc.example/")).notifications).toBeUndefined();
  });

  it("gives the Shell URLs' base when an App's Bridge frames it", async () => {
    vi.stubEnv("SHELL_URL", "https://poc.example");

    expect(
      (await load("https://poc.example/worker?_shell=bridge")).shellUrl,
    ).toBe("https://poc.example");
    expect((await load("https://poc.example/worker")).shellUrl).toBeUndefined();
  });

  it("gives each App's URL when an App's Bridge frames it, for its Own URLs", async () => {
    expect(
      (await load("https://poc.example/worker?_shell=bridge")).appUrls,
    ).toEqual({
      home: "https://poc-home.example",
      worker: "https://poc-worker.example",
      account: "https://poc-account.example/",
      holidays: "https://poc-holidays.example",
      entities: "https://poc-entities.example",
      time: "https://poc-time.example",
      track: "https://poc-track.example",
      files: "https://poc-files.example",
      access: "https://poc-access.example",
      service: "https://poc-service.example",
      inbox: "https://poc-inbox.example",
      settings: "https://poc-settings.example",
    });
    expect((await load("https://poc.example/worker")).appUrls).toBeUndefined();
  });
});

describe("the root route", () => {
  it("shows the gated Apps FGA says the User sees, in the sidebar", async () => {
    renderRoot();

    const nav = await screen.findByRole("navigation", { name: "Apps" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Worker (maintenance planned)", "Account"]);
  });

  it("marks each App under Maintenance in the sidebar, and no Unmigrated Application", async () => {
    renderRoot({
      fga: fakeAsker({
        "app:service": ["can_view"],
        "app:payroll": ["can_view"],
      }),
    });

    const nav = await screen.findByRole("navigation", { name: "Apps" });
    expect(
      within(nav).getByRole("link", { name: "Service (under maintenance)" }),
    ).toHaveAttribute("href", "/service");
    expect(within(nav).getByRole("link", { name: "Payroll" })).toBeVisible();
  });

  it("falls back to Home with a retry while FGA is unavailable, then shows the Apps once it answers", async () => {
    const fga = fakeAsker(
      { "app:worker": ["can_view"] },
      { unavailable: true },
    );
    renderRoot({ fga });

    const nav = await screen.findByRole("navigation", { name: "Apps" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home"]);

    fga.unavailable = false;
    await userEvent.click(
      within(nav).getByRole("button", { name: /Try again/ }),
    );

    expect(
      await within(nav).findByRole("link", {
        name: "Worker (maintenance planned)",
      }),
    ).toBeVisible();
  });

  it("renders the page inside the Shell's navigation and Shell header", async () => {
    renderRoot();

    expect(await screen.findByText("The page")).toBeVisible();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
  });

  it("shows the suite's Planned Maintenance banner above the page", async () => {
    renderRoot();

    const banner = await screen.findByText(
      /Pock will be under maintenance from .*Upgrading Aurora\./,
    );
    expect(banner).toBeVisible();
    expect(
      banner.compareDocumentPosition(screen.getByText("The page")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows Worker's own Planned Maintenance banner beside the suite's in Worker, and marks Worker in the sidebar", async () => {
    renderRoot({ url: "https://poc.example/worker" });

    expect(
      await screen.findByText(/^Worker will be under maintenance from /),
    ).toBeVisible();
    expect(
      screen.getByText(/^Pock will be under maintenance from /),
    ).toBeVisible();
    const nav = screen.getByRole("navigation", { name: "Apps" });
    expect(
      within(nav).getByRole("link", { name: "Worker (maintenance planned)" }),
    ).toBeVisible();
  });

  it("selects nothing in the sidebar while the Inbox is shown", async () => {
    renderRoot({ url: "https://poc.example/inbox" });

    expect(await screen.findByText("At /inbox")).toBeVisible();
    const nav = screen.getByRole("navigation", { name: "Apps" });
    expect(
      within(nav).queryByRole("link", { name: "Inbox" }),
    ).not.toBeInTheDocument();
    for (const link of within(nav).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("opens Settings from the user menu, selecting nothing in the sidebar", async () => {
    const user = userEvent.setup();
    renderRoot({ url: "https://poc.example/worker" });
    expect(await screen.findByText("At /worker")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));
    await user.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Settings",
      }),
    );

    expect(await screen.findByText("At /settings")).toBeVisible();
    const nav = screen.getByRole("navigation", { name: "Apps" });
    expect(
      within(nav).queryByRole("link", { name: "Settings" }),
    ).not.toBeInTheDocument();
    for (const link of within(nav).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
    }
  });

  it("leaves a Bridged Shell for Settings' Shell URL from the user menu", async () => {
    vi.stubEnv("SHELL_URL", "https://poc.example");
    const user = userEvent.setup();
    renderRoot({ url: "https://poc.example/worker?_shell=bridge" });
    expect(await screen.findByText("At /worker")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Ada Lovelace" }));
    const settings = within(await screen.findByRole("menu")).getByRole(
      "menuitem",
      { name: "Settings" },
    );

    expect(settings).toHaveAttribute("href", "https://poc.example/settings");
    expect(settings).toHaveAttribute("target", "_top");
  });

  it("shows a missing page as Pock's status page, Not found", async () => {
    renderRoot({ thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Pock" }),
    ).toBeVisible();
    expect(screen.getByText("Not found")).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to Pock" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("banner")).toHaveTextContent("Pock");
    expect(
      screen.queryByRole("button", { name: "Try again" }),
    ).not.toBeInTheDocument();
  });

  it("shows a failure as Pock's status page, offering to try again", async () => {
    renderRoot({ thrown: data(null, { status: 500 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Pock" }),
    ).toBeVisible();
    expect(screen.getByText("Something went wrong")).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to Pock" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("banner")).toHaveTextContent("Pock");
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});

/**
 * What the Shell posts its Bridge, the top window: in jsdom the Shell is
 * the top window itself, so its own `postMessage`.
 */
function bridgeMessages() {
  const posted: unknown[][] = [];
  vi.spyOn(window, "postMessage").mockImplementation((...args) => {
    posted.push(args);
  });
  return posted;
}

describe("the Notification bell", () => {
  async function bell(name: RegExp | string = /^Notifications/) {
    return screen.findByRole("button", { name });
  }

  async function openSheet() {
    const user = userEvent.setup();
    await user.click(await bell(/^Notifications, /));
    return { user, sheet: await screen.findByRole("dialog") };
  }

  it("opens the User's Notifications with the settings the loader gave", async () => {
    renderRoot();

    await bell("Notifications, 0 unread");
    expect(novu.opened).toEqual([
      expect.objectContaining({
        subscriberId: "ada@example.com",
        subscriberHash: adaHash,
      }),
    ]);
  });

  it("is inert without Novu", async () => {
    delete resource.Novu;
    renderRoot();

    expect(await bell("Notifications")).toBeDisabled();
    expect(novu.opened).toEqual([]);
  });

  it("keeps its count live, and says when it's connected", async () => {
    novu.fake = fakeNotifications([aNotification({ id: "n1" })]);
    renderRoot();

    expect(await bell("Notifications, 1 unread")).not.toHaveAttribute(
      "data-connected",
    );

    novu.fake.connect();
    novu.fake.receive(aNotification({ id: "n2" }));

    expect(await bell("Notifications, 2 unread")).toHaveAttribute(
      "data-connected",
      "true",
    );
  });

  it("loads the latest each time the sheet opens", async () => {
    novu.fake = fakeNotifications([
      aNotification({ body: "Bob Okafor archived Acme Ltd." }),
    ]);
    renderRoot();
    const { user, sheet } = await openSheet();

    expect(
      await within(sheet).findByRole("link", { name: /archived Acme Ltd/ }),
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");
    novu.fake.receive(
      aNotification({
        id: "n2",
        body: "Bob Okafor restored Acme Ltd.",
        createdAt: "2026-12-07T11:00:00.000Z",
      }),
    );
    await user.click(await bell(/^Notifications, /));

    expect(
      await within(await screen.findByRole("dialog")).findByRole("link", {
        name: /restored Acme Ltd/,
      }),
    ).toBeInTheDocument();
  });

  it("keeps the open sheet live as Notifications arrive and are read elsewhere", async () => {
    novu.fake = fakeNotifications([
      aNotification({ id: "n1", body: "Bob Okafor archived Acme Ltd." }),
    ]);
    renderRoot();
    const { sheet } = await openSheet();
    await within(sheet).findByRole("link", { name: /archived Acme Ltd/ });

    novu.fake.receive(
      aNotification({
        id: "n2",
        body: "Bob Okafor restored Acme Ltd.",
        createdAt: "2026-12-07T11:00:00.000Z",
      }),
    );

    expect(
      await within(sheet).findByRole("link", { name: /restored Acme Ltd/ }),
    ).toBeInTheDocument();
    expect(
      within(sheet).getByRole("link", { name: /archived Acme Ltd/ }),
    ).toBeInTheDocument();

    // Read in the Inbox: the sheet follows.
    await novu.fake.client.markRead(["n1", "n2"]);

    expect(
      await within(sheet).findByText("You're all caught up"),
    ).toBeVisible();
  });

  it("leaves out Notifications that are done, and doesn't count them", async () => {
    novu.fake = fakeNotifications([
      aNotification({ id: "n1", body: "Bob Okafor archived Acme Ltd." }),
      aNotification({ id: "n2", body: "Bob Okafor restored Acme Ltd." }),
    ]);
    renderRoot();
    await bell("Notifications, 2 unread");

    // Put away in the Inbox.
    await novu.fake.client.markDone(["n2"]);

    await bell("Notifications, 1 unread");
    const { sheet } = await openSheet();
    expect(
      await within(sheet).findByRole("link", { name: /archived Acme Ltd/ }),
    ).toBeInTheDocument();
    expect(
      within(sheet).queryByRole("link", { name: /restored Acme Ltd/ }),
    ).toBeNull();
  });

  it("links each row to its record's Shell URL", async () => {
    novu.fake = fakeNotifications([
      aNotification({ app: "account", path: "/accounts/1/changes" }),
    ]);
    renderRoot();
    const { sheet } = await openSheet();

    expect(
      await within(sheet).findByRole("link", { name: /Plan and Seats/ }),
    ).toHaveAttribute("href", "/account/accounts/1/changes");
  });

  it("marks a chosen row read, closes, and navigates to it as the sidebar does", async () => {
    novu.fake = fakeNotifications([
      aNotification({ id: "n1", app: "account", path: "/accounts/1" }),
    ]);
    renderRoot();
    const { user, sheet } = await openSheet();

    await user.click(
      await within(sheet).findByRole("link", { name: /Plan and Seats/ }),
    );

    expect(await screen.findByText("At /account/accounts/1")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(novu.fake.calls.markRead).toEqual(["n1"]);
    expect(await bell("Notifications, 0 unread")).toBeInTheDocument();
  });

  it("navigates without waiting for mark-read", async () => {
    novu.fake = fakeNotifications([aNotification({ path: "/accounts/1" })]);
    novu.fake.client.markRead = () => new Promise(() => {});
    renderRoot();
    const { user, sheet } = await openSheet();

    await user.click(
      await within(sheet).findByRole("link", { name: /Plan and Seats/ }),
    );

    expect(await screen.findByText("At /account/accounts/1")).toBeVisible();
  });

  it.each([
    ["an App the Shell doesn't have", { app: "elsewhere", path: "/x" }],
    ["a path to another site", { app: "account", path: "//evil.example/x" }],
    ["a path not starting with /", { app: "account", path: "accounts/1" }],
  ])("won't open a row for %s", async (_, target) => {
    novu.fake = fakeNotifications([aNotification(target)]);
    renderRoot();
    const { user, sheet } = await openSheet();

    const row = await within(sheet).findByRole("link", {
      name: /Plan and Seats/,
    });
    expect(row).not.toHaveAttribute("href");
    await user.click(row);

    expect(screen.getByText("The page")).toBeVisible();
  });

  it("links a Bridged Shell's rows to their Shell URLs in the whole window, for a new tab", async () => {
    vi.stubEnv("SHELL_URL", "https://poc.example");
    novu.fake = fakeNotifications([aNotification({ path: "/accounts/1" })]);
    renderRoot({ url: "https://poc.example/worker?_shell=bridge" });
    const { sheet } = await openSheet();

    const row = await within(sheet).findByRole("link", {
      name: /Plan and Seats/,
    });
    expect(row).toHaveAttribute(
      "href",
      "https://poc.example/account/accounts/1",
    );
    expect(row).toHaveAttribute("target", "_top");
  });

  it("asks a Bridged Shell's Bridge to leave for a chosen row, as an App's link does", async () => {
    vi.stubEnv("SHELL_URL", "https://poc.example");
    const posted = bridgeMessages();
    novu.fake = fakeNotifications([
      aNotification({
        id: "n1",
        app: "account",
        path: "/accounts/1?tab=notes",
      }),
    ]);
    renderRoot({ url: "https://poc.example/worker?_shell=bridge" });
    const { user, sheet } = await openSheet();

    await user.click(
      await within(sheet).findByRole("link", { name: /Plan and Seats/ }),
    );

    expect(posted).toEqual([
      [
        {
          type: "poc:navigate",
          slug: "account",
          path: "/accounts/1",
          search: "?tab=notes",
          hash: "",
        },
        "https://poc-worker.example",
      ],
    ]);
    expect(novu.fake.calls.markRead).toEqual(["n1"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks a Bridged Shell's Bridge to leave for the Inbox", async () => {
    vi.stubEnv("SHELL_URL", "https://poc.example");
    const posted = bridgeMessages();
    renderRoot({ url: "https://poc.example/worker?_shell=bridge" });
    const { user, sheet } = await openSheet();

    const viewAll = within(sheet).getByRole("link", {
      name: "View all in Inbox",
    });
    expect(viewAll).toHaveAttribute("href", "https://poc.example/inbox");
    await user.click(viewAll);

    expect(posted).toEqual([
      [
        {
          type: "poc:navigate",
          slug: "inbox",
          path: "/",
          search: "",
          hash: "",
        },
        "https://poc-worker.example",
      ],
    ]);
  });

  it("marks all read", async () => {
    novu.fake = fakeNotifications([
      aNotification({ id: "n1" }),
      aNotification({ id: "n2" }),
    ]);
    renderRoot();
    const { user, sheet } = await openSheet();

    await user.click(
      within(sheet).getByRole("button", { name: "Mark all read" }),
    );

    expect(
      await within(sheet).findByText("You're all caught up"),
    ).toBeVisible();
    expect(novu.fake.calls.markAllRead).toEqual([undefined]);
    await waitFor(() =>
      expect(
        within(sheet).getByRole("region", { name: "Earlier" }),
      ).toBeVisible(),
    );
    await user.keyboard("{Escape}");
    expect(await bell("Notifications, 0 unread")).toBeInTheDocument();
  });

  it("goes to the Inbox from View all in Inbox", async () => {
    renderRoot();
    const { user, sheet } = await openSheet();

    await user.click(
      within(sheet).getByRole("link", { name: "View all in Inbox" }),
    );

    expect(await screen.findByText("At /inbox")).toBeVisible();
  });
});

describe("toasts for new Notifications", () => {
  /** Waits for the bell to be live, so arrivals are heard. */
  async function ready() {
    await screen.findByRole("button", { name: /^Notifications, / });
  }

  it("shows a new Notification's sentence, which opens its record and marks it read", async () => {
    renderRoot({ url: "https://poc.example/worker" });
    await ready();

    novu.fake!.receive(
      aNotification({ id: "n7", app: "account", path: "/accounts/1" }),
    );

    const toast = await screen.findByRole("link", {
      name: /Acme Ltd.*Bob Okafor changed Plan and Seats\./,
    });
    await userEvent.setup().click(toast);

    expect(await screen.findByText("At /account/accounts/1")).toBeVisible();
    expect(novu.fake!.calls.markRead).toEqual(["n7"]);
    await waitFor(() =>
      expect(
        screen.queryByRole("link", { name: /Plan and Seats/ }),
      ).not.toBeInTheDocument(),
    );
  });

  /**
   * Waits until the bell has counted an arrival, and long enough after for
   * a toast to have shown (the Toaster draws one a tick after it's asked),
   * then checks none has.
   */
  async function expectNoToast(unread: number) {
    await screen.findByRole("button", {
      name: `Notifications, ${unread} unread`,
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  }

  it("asks a Bridged Shell's Bridge to leave for a toast's record", async () => {
    vi.stubEnv("SHELL_URL", "https://poc.example");
    const posted = bridgeMessages();
    renderRoot({ url: "https://poc.example/worker?_shell=bridge" });
    await ready();

    novu.fake!.receive(aNotification({ app: "account", path: "/accounts/1" }));
    await userEvent
      .setup()
      .click(await screen.findByRole("link", { name: /Plan and Seats/ }));

    expect(posted).toEqual([
      [
        {
          type: "poc:navigate",
          slug: "account",
          path: "/accounts/1",
          search: "",
          hash: "",
        },
        "https://poc-worker.example",
      ],
    ]);
  });

  it("shows none while the Inbox is the current App", async () => {
    renderRoot({ url: "https://poc.example/inbox" });
    await ready();

    novu.fake!.receive(aNotification());

    await expectNoToast(1);
  });

  it("shows none for an arrival heard while the tab is hidden, then or later", async () => {
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden");
    renderRoot({ url: "https://poc.example/worker" });
    await ready();

    novu.fake!.receive(aNotification());
    await expectNoToast(1);

    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));

    await expectNoToast(1);
  });

  it("shows the sentence without a link for a Notification its row can't open", async () => {
    renderRoot({ url: "https://poc.example/worker" });
    await ready();

    novu.fake!.receive(aNotification({ app: "elsewhere", path: "/x" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Acme LtdBob Okafor changed Plan and Seats.",
    );
    expect(
      within(screen.getByRole("status")).queryByRole("link"),
    ).not.toBeInTheDocument();
  });
});
