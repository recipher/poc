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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import App, { ErrorBoundary, Layout, loader } from "./root";

const administrator = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: ["administrator"],
};

const worker = { ...administrator, id: "auth0|bob", name: "Bob", roles: [] };

type User = typeof administrator;

/** The page's Impersonation, as the auth middleware leaves it: offered. */
const impersonation = { offered: true };

/** A request's context, as the auth middleware leaves it for `user`. */
function requestContext(user: User) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(impersonationContext, impersonation);
  return context;
}

function load(user: User, cookie?: string) {
  return loader({
    request: new Request("https://service.test/", {
      headers: cookie ? { Cookie: cookie } : {},
    }),
    context: requestContext(user),
    params: {},
  } as unknown as Parameters<typeof loader>[0]);
}

/** A page, standing in for Service's, with its own heading and title. */
function Page() {
  return <h1>Page</h1>;
}

const meta = () => [{ title: "Page" }];

/**
 * The root route, for `user`, around a page, or a page that throws
 * `thrown`.
 */
function renderRoot({ user, thrown }: { user: User; thrown?: unknown }) {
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
            index: true,
            Component: Page,
            meta,
            loader: () => {
              if (thrown !== undefined) throw thrown;
              return null;
            },
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(user),
  );
  render(<Stub />, { container: document });
}

// ScrollRestoration scrolls, which jsdom doesn't implement.
beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the root loader", () => {
  it("gives the signed-in User, and no Isolation data when framed", () => {
    const data = load(administrator);
    expect(data.user).toEqual(administrator);
    expect(data.isolation).toBeUndefined();
  });

  it("permits an Administrator, and no one else", () => {
    expect(load(administrator).permitted).toBe(true);
    expect(load(worker).permitted).toBe(false);
  });

  it("gives the navigation and header's data in Isolation, with the page's Impersonation", () => {
    vi.stubEnv("POC_ISOLATED", "1");
    expect(load(administrator, "sidebar_state=false").isolation).toMatchObject({
      user: administrator,
      roles: ["administrator"],
      sidebarOpen: false,
      impersonation,
    });
  });
});

describe("the root route", () => {
  it("shows an Administrator the page, with the User for e2e", async () => {
    renderRoot({ user: administrator });

    expect(await screen.findByRole("heading", { name: "Page" })).toBeVisible();
    expect(screen.getByTestId("user")).toHaveTextContent("Alice");
    expect(document.title).toBe("Page");
  });

  it("shows anyone else the Not permitted panel, titled as it is", async () => {
    renderRoot({ user: worker });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(
      screen.getByText("Only Administrators can use Service."),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Page" })).toBeNull();
    expect(document.title).toBe("Not permitted");
  });

  it("says a missing page couldn't be found", async () => {
    renderRoot({ user: administrator, thrown: data(null, { status: 404 }) });

    expect(await screen.findByRole("heading", { name: "404" })).toBeVisible();
    expect(
      screen.getByText("The requested page could not be found."),
    ).toBeVisible();
  });

  it("shows anyone else the panel for a missing page too", async () => {
    renderRoot({ user: worker, thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "404" })).toBeNull();
  });

  it("gives another error response's status text", async () => {
    renderRoot({
      user: administrator,
      thrown: new Response(null, { status: 403, statusText: "Forbidden" }),
    });

    expect(await screen.findByRole("heading", { name: "Error" })).toBeVisible();
    expect(screen.getByText("Forbidden")).toBeVisible();
  });

  it("shows a thrown error's message and stack on a dev server", async () => {
    renderRoot({ user: administrator, thrown: new Error("Something broke") });

    expect(await screen.findByRole("heading", { name: "Oops!" })).toBeVisible();
    expect(screen.getByText("Something broke")).toBeVisible();
    expect(screen.getByText(/at /, { selector: "code" })).toBeInTheDocument();
  });
});
