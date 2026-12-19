import { fireEvent, render, screen } from "@testing-library/react";
import {
  impersonationContext,
  userContext,
} from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import { type FakeAsker, fakeAsker } from "@poc/fga/testing";
import {
  createRoutesStub,
  data,
  Form,
  RouterContextProvider,
  useLoaderData,
  useRouteError,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App, { ErrorBoundary, Layout, loader, middleware } from "./root";

// The whole suite's Maintenance is planned (ADR 0054), and Service's, and
// Worker's, which Service doesn't show. Read as Service's sign-in is
// made, so set before.
const { planned } = vi.hoisted(() => {
  const planned = {
    suite: { at: "2030-06-01T18:00:00Z", message: "Upgrading Aurora." },
    apps: {
      service: { at: "2030-05-01T09:00:00Z", until: "2030-05-01T10:00:00Z" },
      worker: { at: "2030-05-02T09:00:00Z" },
    },
  };
  process.env.POC_MAINTENANCE = JSON.stringify({ planned });
  return { planned };
});

const administrator = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

const worker = { ...administrator, id: "auth0|bob", name: "Bob" };

/** What FGA says of `user`: only the Administrator may view Service. */
function askerFor(user: { id: string }) {
  return fakeAsker(
    user.id === administrator.id ? { "app:service": ["can_view"] } : {},
  );
}

type User = typeof administrator;

/** The page's Impersonation, as the auth middleware leaves it: offered. */
const impersonation = { offered: true };

/**
 * A request's context, as the root middleware leaves it for `user`, asking
 * FGA through `fga` (by default, what FGA says of `user`).
 */
function requestContext(user: User, fga: FakeAsker = askerFor(user)) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(impersonationContext, impersonation);
  context.set(fgaContext, fga);
  return context;
}

function load(user: User, cookie?: string, fga?: FakeAsker) {
  return loader({
    request: new Request("https://service.test/", {
      headers: cookie ? { Cookie: cookie } : {},
    }),
    context: requestContext(user, fga),
    params: {},
  } as unknown as Parameters<typeof loader>[0]);
}

/**
 * A page, standing in for Service's, with its own heading and title, and a
 * form that posts to its own action.
 */
function Page() {
  return (
    <>
      <h1>Page</h1>
      <Form method="post">
        <button type="submit">Save</button>
      </Form>
    </>
  );
}

const meta = () => [{ title: "Page" }];

/** The root's App gate: last in its middleware. */
const gate = middleware.at(-1)!;

/**
 * The root route, for `user`, gated as the root's middleware gates it,
 * around a page, or a page that throws `thrown`. `ran` hears each time the
 * page's loader or action runs.
 */
function renderRoot({
  user,
  thrown,
  fga = askerFor(user),
  ran = vi.fn(),
}: {
  user: User;
  thrown?: unknown;
  fga?: FakeAsker;
  ran?: (what: "loader" | "action") => void;
}) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        middleware: [gate],
        loader: () => load(user, undefined, fga),
        Component: function Root() {
          const loaderData = useLoaderData<typeof loader>();
          return (
            <Layout>
              <App {...({ loaderData } as Parameters<typeof App>[0])} />
            </Layout>
          );
        },
        ErrorBoundary: function Boundary() {
          const error = useRouteError();
          return (
            <Layout>
              <ErrorBoundary
                {...({ error } as Parameters<typeof ErrorBoundary>[0])}
              />
            </Layout>
          );
        },
        children: [
          {
            index: true,
            Component: Page,
            meta,
            loader: () => {
              ran("loader");
              if (thrown !== undefined) throw thrown;
              return null;
            },
            action: () => {
              ran("action");
              return null;
            },
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(user, fga),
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
    const data = await load(administrator);
    expect(data.user).toEqual(administrator);
    expect(data.isolation).toBeUndefined();
  });

  it("gives the navigation and Shell header's data in Isolation, with the Apps the User sees and the page's Impersonation", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    expect(
      (await load(administrator, "sidebar_state=false")).isolation,
    ).toMatchObject({
      user: administrator,
      visibleApps: ["service"],
      sidebarOpen: false,
      impersonation,
    });
  });
});

describe("Planned Maintenance in the root loader", () => {
  it("gives the suite's and Service's own in Isolation, for the banners", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    expect((await load(administrator)).isolation?.planned).toEqual({
      suite: planned.suite,
      app: planned.apps.service,
      now: expect.any(Number),
    });
  });

  it("gives none in Shell mode, where the Shell shows it", async () => {
    expect((await load(administrator)).isolation?.planned).toBeUndefined();
  });
});

describe("the root route", () => {
  it("shows an Administrator the page, with the User for e2e", async () => {
    renderRoot({ user: administrator });

    expect(await screen.findByRole("heading", { name: "Page" })).toBeVisible();
    expect(screen.getByTestId("user")).toHaveTextContent("Alice");
    expect(document.title).toBe("Page");
  });

  it("shows anyone else the Not permitted panel, titled as it is, and runs no page's loader", async () => {
    const ran = vi.fn();
    renderRoot({ user: worker, ran });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(
      screen.getByText("Only Administrators can use Service."),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Page" })).toBeNull();
    expect(document.title).toBe("Not permitted");
    expect(screen.getByTestId("user")).toHaveTextContent("Bob");
    expect(ran).not.toHaveBeenCalled();
  });

  it("refuses a page's action from a User who is no longer an Administrator", async () => {
    const ran = vi.fn();
    const fga = askerFor(administrator);
    renderRoot({ user: administrator, fga, ran });
    const save = await screen.findByRole("button", { name: "Save" });
    ran.mockClear();

    fga.check = async () => false;
    fireEvent.click(save);

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(ran).not.toHaveBeenCalled();
  });

  it("shows the error, with Try again, when FGA doesn't answer, never Not permitted", async () => {
    renderRoot({
      user: administrator,
      fga: fakeAsker({ "app:service": ["can_view"] }, { unavailable: true }),
    });

    expect(
      await screen.findByRole("heading", {
        name: "Service couldn’t check your access",
      }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByText("Not permitted")).toBeNull();
  });

  it("shows a missing page as the Not found status page, without a top bar", async () => {
    renderRoot({ user: administrator, thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Service" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Not found")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Service" }),
    ).toHaveAttribute("href", "/");
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  });

  it("shows a server error as the Something went wrong status page, without a top bar", async () => {
    renderRoot({ user: administrator, thrown: data(null, { status: 500 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Service" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Service" }),
    ).toHaveAttribute("href", "/");
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  });

  it("shows the status page inside the Isolation chrome in Isolation", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    renderRoot({ user: administrator, thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Service" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Not found")).toBeInTheDocument();
    // The Isolation chrome's Shell header, with the User's menu.
    expect(screen.getByRole("banner")).toBeInTheDocument();
  });

  it("shows anyone else the panel for a missing page too", async () => {
    renderRoot({ user: worker, thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(screen.queryByText("Not found")).toBeNull();
  });
});
