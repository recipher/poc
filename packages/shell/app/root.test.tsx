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

import App, { ErrorBoundary, Layout, loader, middleware } from "./root";

vi.mock("sst", () => ({
  Resource: {
    Home: { url: "https://poc-home.example" },
    Worker: { url: "https://poc-worker.example" },
    Account: { url: "https://poc-account.example/" },
    Access: { url: "https://poc-access.example" },
    Service: { url: "https://poc-service.example" },
  },
}));

const user = {
  id: "auth0|ada",
  name: "Ada Lovelace",
  email: "ada@example.com",
  roles: ["administrator"],
};

/** A request's context, as the auth middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  return context;
}

function load(url: string, headers: Record<string, string> = {}) {
  return loader({
    request: new Request(url, { headers }),
    context: requestContext(),
    params: {},
  } as unknown as Parameters<typeof loader>[0]);
}

/** The root route, around one page that renders or throws `thrown`. */
function renderRoot({ thrown }: { thrown?: unknown } = {}) {
  const Stub = createRoutesStub(
    [
      {
        id: "root",
        loader: () => load("https://poc.example/"),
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
      "frame-ancestors 'self' https://poc-home.example https://poc-worker.example https://poc-account.example https://poc-access.example https://poc-service.example",
    );
  });
});

describe("the root loader", () => {
  it("gives the User, and the sidebar and theme their cookies keep", () => {
    expect(
      load("https://poc.example/", {
        Cookie: "sidebar_state=false; theme=dark",
      }),
    ).toEqual({
      sidebarOpen: false,
      theme: "dark",
      shellUrl: undefined,
      user,
      impersonation: { offered: false },
    });
  });

  it("gives the page's Impersonation, as the auth middleware left it", () => {
    const impersonation = { offered: false, impersonator: user };
    const context = requestContext();
    context.set(impersonationContext, impersonation);

    expect(
      loader({
        request: new Request("https://poc.example/"),
        context,
        params: {},
      } as unknown as Parameters<typeof loader>[0]).impersonation,
    ).toEqual(impersonation);
  });

  it("gives the Shell URLs' base when an App's Bridge frames it", () => {
    vi.stubEnv("SHELL_URL", "https://poc.example");

    expect(load("https://poc.example/worker?_shell=bridge").shellUrl).toBe(
      "https://poc.example",
    );
    expect(load("https://poc.example/worker").shellUrl).toBeUndefined();
  });

  it("gives each App's URL when an App's Bridge frames it, for its Own URLs", () => {
    expect(load("https://poc.example/worker?_shell=bridge").appUrls).toEqual({
      home: "https://poc-home.example",
      worker: "https://poc-worker.example",
      account: "https://poc-account.example/",
      access: "https://poc-access.example",
      service: "https://poc-service.example",
    });
    expect(load("https://poc.example/worker").appUrls).toBeUndefined();
  });
});

describe("the root route", () => {
  it("renders the page inside the Shell's navigation and header", async () => {
    renderRoot();

    expect(await screen.findByText("The page")).toBeVisible();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
  });

  it("says a missing page couldn't be found", async () => {
    renderRoot({ thrown: data(null, { status: 404 }) });

    expect(await screen.findByRole("heading", { name: "404" })).toBeVisible();
    expect(
      screen.getByText("The requested page could not be found."),
    ).toBeVisible();
  });

  it("gives another error response's status text", async () => {
    renderRoot({
      thrown: new Response(null, { status: 403, statusText: "Forbidden" }),
    });

    expect(await screen.findByRole("heading", { name: "Error" })).toBeVisible();
    expect(screen.getByText("Forbidden")).toBeVisible();
  });

  it("shows a thrown error's message and stack on a dev server", async () => {
    renderRoot({ thrown: new Error("Something broke") });

    expect(await screen.findByRole("heading", { name: "Oops!" })).toBeVisible();
    expect(screen.getByText("Something broke")).toBeVisible();
    expect(screen.getByText(/at /, { selector: "code" })).toBeInTheDocument();
  });
});
