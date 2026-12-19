import { render, screen } from "@testing-library/react";
import {
  impersonationContext,
  userContext,
} from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import { type FakeAsker, fakeAsker } from "@poc/fga/testing";
import {
  createRoutesStub,
  data,
  RouterContextProvider,
  useLoaderData,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App, { ErrorBoundary, Layout, loader } from "./root";

// The whole suite's Maintenance is planned (ADR 0054), and Home's, and
// Worker's, which Home doesn't show. Read as Home's sign-in is
// made, so set before.
const { planned } = vi.hoisted(() => {
  const planned = {
    suite: { at: "2030-06-01T18:00:00Z", message: "Upgrading Aurora." },
    apps: {
      home: { at: "2030-05-01T09:00:00Z", until: "2030-05-01T10:00:00Z" },
      worker: { at: "2030-05-02T09:00:00Z" },
    },
  };
  process.env.POC_MAINTENANCE = JSON.stringify({ planned });
  return { planned };
});

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

/** The page's Impersonation, as the auth middleware leaves it: offered. */
const impersonation = { offered: true };

/** A request's context, as the root middleware leaves it, asking FGA through `fga`. */
function requestContext(fga: FakeAsker = fakeAsker()) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(impersonationContext, impersonation);
  context.set(fgaContext, fga);
  return context;
}

function load(cookie?: string, fga?: FakeAsker) {
  return loader({
    request: new Request("https://home.test/", {
      headers: cookie ? { Cookie: cookie } : {},
    }),
    context: requestContext(fga),
    params: {},
  } as unknown as Parameters<typeof loader>[0]);
}

/** The root route, around one page that renders `page` or throws `thrown`. */
function renderRoot({
  page = () => <p>The page</p>,
  thrown,
}: {
  page?: () => React.ReactNode;
  thrown?: unknown;
}) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => load(),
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
            Component: page,
            loader: () => {
              if (thrown !== undefined) throw thrown;
              return null;
            },
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub />, { container: document });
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

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the root loader", () => {
  it("gives the signed-in User, and no Isolation data when framed", async () => {
    const data = await load();
    expect(data.user).toEqual(user);
    expect(data.isolation).toBeUndefined();
  });

  it("gives the navigation and Shell header's data in Isolation, with the Apps the User sees and the page's Impersonation", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    const fga = fakeAsker({ "app:account": ["can_view"] });
    expect((await load("sidebar_state=false", fga)).isolation).toMatchObject({
      user,
      visibleApps: ["account"],
      sidebarOpen: false,
      impersonation,
    });
  });

  it("falls back to the Apps outside FGA in Isolation while FGA is unavailable, and still loads", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    const fga = fakeAsker({}, { unavailable: true });
    expect((await load(undefined, fga)).isolation?.visibleApps).toBe(
      "unavailable",
    );
  });
});

describe("Planned Maintenance in the root loader", () => {
  it("gives the suite's and Home's own in Isolation, for the banners", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    expect((await load()).isolation?.planned).toEqual({
      suite: planned.suite,
      app: planned.apps.home,
      now: expect.any(Number),
    });
  });

  it("gives none in Shell mode, where the Shell shows it", async () => {
    expect((await load()).isolation?.planned).toBeUndefined();
  });
});

describe("the root route", () => {
  it("renders the page, with the User for e2e", async () => {
    renderRoot({});
    expect(await screen.findByText("The page")).toBeInTheDocument();
    expect(screen.getByTestId("user")).toHaveTextContent("Alice");
  });

  it("shows a missing page as the Not found status page, without a top bar", async () => {
    renderRoot({ thrown: data(null, { status: 404 }) });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Home" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  });

  it("shows a server error as the Something went wrong status page, without a top bar", async () => {
    renderRoot({ thrown: data(null, { status: 500 }) });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Home" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  });

  it("shows the status page inside the Isolation chrome in Isolation", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    renderRoot({ thrown: data(null, { status: 404 }) });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Home" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Not found")).toBeInTheDocument();
    // The Isolation chrome's Shell header, with the User's menu.
    expect(screen.getByRole("banner")).toBeInTheDocument();
  });
});
