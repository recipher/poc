import { toastSuccess } from "@poc/ui/components/sonner";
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

// The whole suite's Maintenance is planned (ADR 0054), and Account's, and
// Worker's, which Account doesn't show. Read as Account's sign-in is
// made, so set before.
const { planned } = vi.hoisted(() => {
  const planned = {
    suite: { at: "2030-06-01T18:00:00Z", message: "Upgrading Aurora." },
    apps: {
      account: { at: "2030-05-01T09:00:00Z", until: "2030-05-01T10:00:00Z" },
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

/** Alice may view Account, as an Owner or an Administrator. */
const viewer = () => fakeAsker({ "app:account": ["can_view"] });

/**
 * A request's context, as the root middleware leaves it: asking FGA as
 * Alice through `fga`.
 */
function requestContext(fga: FakeAsker = viewer()) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(impersonationContext, impersonation);
  context.set(fgaContext, fga);
  return context;
}

function load(cookie?: string, fga?: FakeAsker) {
  return loader({
    request: new Request("https://account.test/accounts", {
      headers: cookie ? { Cookie: cookie } : {},
    }),
    context: requestContext(fga),
    params: {},
  } as unknown as Parameters<typeof loader>[0]);
}

/** The root's App gate: last in its middleware. */
const gate = middleware.at(-1)!;

/**
 * The root route, gated as the root's middleware gates it, around one page
 * that renders `page` or throws `thrown`. `ran` hears each time the page's
 * loader or action runs.
 */
function renderRoot({
  page = () => <p>The page</p>,
  thrown,
  fga = viewer(),
  ran = vi.fn(),
}: {
  page?: () => React.ReactNode;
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
        loader: () => load(undefined, fga),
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
            Component: page,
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
    requestContext(fga),
  );
  render(<Stub />, { container: document });
}

/** A page with a form that posts to its own action. */
function PageWithForm() {
  return (
    <Form method="post">
      <button type="submit">Save</button>
    </Form>
  );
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
  document.documentElement.classList.remove("dark");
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
    const fga = fakeAsker({
      "app:account": ["can_view"],
      "app:worker": ["can_view"],
    });
    expect((await load("sidebar_state=false", fga)).isolation).toMatchObject({
      user,
      visibleApps: expect.arrayContaining(["worker", "account"]),
      sidebarOpen: false,
      impersonation,
    });
  });

  it("falls back to the Apps outside FGA in Isolation's sidebar while FGA is unavailable, as the gate fails", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    const fga = viewer();
    fga.visibleApps = () => fakeAsker({}, { unavailable: true }).visibleApps();
    expect((await load(undefined, fga)).isolation?.visibleApps).toBe(
      "unavailable",
    );
  });
});

describe("Planned Maintenance in the root loader", () => {
  it("gives the suite's and Account's own in Isolation, for the banners", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    expect((await load()).isolation?.planned).toEqual({
      suite: planned.suite,
      app: planned.apps.account,
      now: expect.any(Number),
    });
  });

  it("gives none in Shell mode, where the Shell shows it", async () => {
    expect((await load()).isolation?.planned).toBeUndefined();
  });
});

describe("the root route's gate", () => {
  it("turns away a User who can't view Account with Not permitted, saying why, and runs no page's loader", async () => {
    const ran = vi.fn();
    renderRoot({ fga: fakeAsker(), ran });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/nothing for you here/)).toBeInTheDocument();
    expect(screen.queryByText("The page")).not.toBeInTheDocument();
    expect(screen.getByTestId("user")).toHaveTextContent("Alice");
    expect(ran).not.toHaveBeenCalled();
  });

  it("refuses a page's action from a User who can no longer view Account", async () => {
    const ran = vi.fn();
    const fga = viewer();
    renderRoot({ page: PageWithForm, fga, ran });
    const save = await screen.findByRole("button", { name: "Save" });
    ran.mockClear();

    fga.check = async () => false;
    fireEvent.click(save);

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeInTheDocument();
    expect(ran).not.toHaveBeenCalled();
  });

  it("shows the error, with Try again, when FGA doesn't answer, never Not permitted", async () => {
    const fga = fakeAsker(
      { "app:account": ["can_view"] },
      { unavailable: true },
    );
    renderRoot({ fga });

    expect(
      await screen.findByRole("heading", {
        name: "Account couldn’t check your access",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Not permitted")).not.toBeInTheDocument();

    fga.unavailable = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("The page")).toBeInTheDocument();
  });
});

describe("the root route", () => {
  it("renders the page, with the User for e2e", async () => {
    renderRoot({});
    expect(await screen.findByText("The page")).toBeInTheDocument();
    expect(screen.getByTestId("user")).toHaveTextContent("Alice");
  });

  it("shows a page's toast, in the theme the page shows", async () => {
    renderRoot({
      page: () => (
        <button type="button" onClick={() => toastSuccess("Saved Acme")}>
          Save
        </button>
      ),
    });
    const save = await screen.findByRole("button", { name: "Save" });
    // As the Shell's theme leaves it (chooseTheme).
    document.documentElement.classList.add("dark");

    fireEvent.click(save);

    const toast = await screen.findByRole("status");
    expect(toast).toHaveTextContent("Saved Acme");
    expect(toast.closest("[data-sonner-theme]")).toHaveAttribute(
      "data-sonner-theme",
      "dark",
    );
  });

  it("shows a missing page as the Not found status page, without a top bar", async () => {
    renderRoot({ thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Account" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Not found")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Account" }),
    ).toHaveAttribute("href", "/");
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  });

  it("shows a server error as the Something went wrong status page, without a top bar", async () => {
    renderRoot({ thrown: data(null, { status: 500 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Account" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Account" }),
    ).toHaveAttribute("href", "/");
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  });

  it("shows the status page inside the Isolation chrome in Isolation", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    renderRoot({ thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Account" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Not found")).toBeInTheDocument();
    // The Isolation chrome's Shell header, with the User's menu.
    expect(screen.getByRole("banner")).toBeInTheDocument();
  });
});
