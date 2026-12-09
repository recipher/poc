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
  RouterContextProvider,
  useLoaderData,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App, { ErrorBoundary, Layout, loader } from "./root";

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: [],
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

/** The root route, around one page that renders `page` or throws `thrown`. */
function renderRoot({
  page = () => <p>The page</p>,
  thrown,
  fga,
}: {
  page?: () => React.ReactNode;
  thrown?: unknown;
  fga?: FakeAsker;
}) {
  const Stub = createRoutesStub(
    [
      {
        id: "root",
        loader: () => load(undefined, fga),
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

afterEach(() => {
  document.documentElement.classList.remove("dark");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the root loader", () => {
  it("gives the signed-in User, and no Isolation data when framed", async () => {
    const data = await load();
    expect(data.user).toEqual(user);
    expect(data.permitted).toBe(true);
    expect(data.isolation).toBeUndefined();
  });

  it("gives the navigation and header's data in Isolation, with the Apps the User sees and the page's Impersonation", async () => {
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

describe("the root route's gate", () => {
  it("turns away a User who can't view Account with Not permitted, saying why", async () => {
    renderRoot({ fga: fakeAsker() });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/nothing for you here/)).toBeInTheDocument();
    expect(screen.queryByText("The page")).not.toBeInTheDocument();
  });

  it("shows the error, with Try again, when FGA doesn't answer, never Not permitted", async () => {
    const fga = fakeAsker(
      { "app:account": ["can_view"] },
      { unavailable: true },
    );
    renderRoot({ fga });

    expect(
      await screen.findByRole("heading", {
        name: "Account couldn't check your access",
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

  it("says a missing page couldn't be found", async () => {
    renderRoot({ thrown: data(null, { status: 404 }) });
    expect(
      await screen.findByRole("heading", { name: "404" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The requested page could not be found."),
    ).toBeInTheDocument();
  });

  it("gives another error response's status text", async () => {
    renderRoot({
      thrown: new Response(null, { status: 403, statusText: "Forbidden" }),
    });
    expect(
      await screen.findByRole("heading", { name: "Error" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Forbidden")).toBeInTheDocument();
  });

  it("shows a thrown error's message and stack on a dev server", async () => {
    renderRoot({ thrown: new Error("Something broke") });
    expect(
      await screen.findByRole("heading", { name: "Oops!" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Something broke")).toBeInTheDocument();
    expect(screen.getByText(/at /, { selector: "code" })).toBeInTheDocument();
  });
});
