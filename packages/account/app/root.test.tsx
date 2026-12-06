import { toastSuccess } from "@poc/ui/components/sonner";
import { fireEvent, render, screen } from "@testing-library/react";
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

/** A request's context, as the auth middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(impersonationContext, impersonation);
  return context;
}

function load(cookie?: string) {
  return loader({
    request: new Request("https://account.test/accounts", {
      headers: cookie ? { Cookie: cookie } : {},
    }),
    context: requestContext(),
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

afterEach(() => {
  document.documentElement.classList.remove("dark");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the root loader", () => {
  it("gives the signed-in User, and no Isolation data when framed", () => {
    const data = load();
    expect(data.user).toEqual(user);
    expect(data.isolation).toBeUndefined();
  });

  it("gives the navigation and header's data in Isolation, with the page's Impersonation", () => {
    vi.stubEnv("POC_ISOLATED", "1");
    expect(load("sidebar_state=false").isolation).toMatchObject({
      user,
      roles: [],
      sidebarOpen: false,
      impersonation,
    });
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
