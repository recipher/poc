import { type Grants, fakeAsker } from "@poc/fga/testing";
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
  useRouteError,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fgaContext } from "./lib/fga.server";
import App, { ErrorBoundary, Layout, loader, middleware } from "./root";
import LegalEntities, { meta } from "./routes/legal-entities";
import LegalEntitiesIndex from "./routes/legal-entities-index";
import Sections from "./routes/sections";

// The whole suite's Maintenance is planned (ADR 0054), and Entities' own, and
// Worker's, which Entities doesn't show. Read as Entities' sign-in is made, so
// set before.
const { planned } = vi.hoisted(() => {
  const planned = {
    suite: { at: "2030-06-01T18:00:00Z", message: "Upgrading Aurora." },
    apps: {
      entities: { at: "2030-05-01T09:00:00Z", until: "2030-05-01T10:00:00Z" },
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

type User = typeof administrator;

/** The list's data, with no Legal Entities and no Accounts. */
const emptyList = {
  query: "",
  archived: false,
  page: 1,
  pages: 1,
  size: 10,
  belongsTo: undefined,
  accounts: [],
  legalEntities: [],
};

/** What FGA grants each User: alice may view Entities, and Bob nothing. */
const grantsOf: Record<string, Grants> = {
  [administrator.id]: { "app:entities": ["can_view"] },
};

/** The page's Impersonation, as the auth middleware leaves it: offered. */
const impersonation = { offered: true };

/**
 * A request's context, as the root middleware leaves it for `user`, with
 * FGA answering from the User's grants, or unavailable.
 */
function requestContext(
  user: User,
  { unavailable = false }: { unavailable?: boolean } = {},
) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(impersonationContext, impersonation);
  context.set(fgaContext, fakeAsker(grantsOf[user.id] ?? {}, { unavailable }));
  return context;
}

function load(user: User, options?: { unavailable?: boolean }) {
  return loader({
    request: new Request("https://entities.test/entities"),
    context: requestContext(user, options),
    params: {},
  } as unknown as Parameters<typeof loader>[0]);
}

/** The root's App gate: last in its middleware. */
const gate = middleware.at(-1)!;

/**
 * The root route at `url` (`/entities` by default), for `user`, gated as the root's
 * middleware gates it, around Entities' page, or a page that throws
 * `thrown`. `ran` hears each time the page's loader runs.
 */
function renderRoot({
  user,
  thrown,
  url = "/entities",
  unavailable,
  ran = vi.fn(),
}: {
  user: User;
  thrown?: unknown;
  url?: string;
  unavailable?: boolean;
  ran?: () => void;
}) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        middleware: [gate],
        loader: () => load(user, { unavailable }),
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
            Component: Sections,
            loader: () => ({ administrator: true }),
            children: [
              {
                path: "/entities",
                Component: LegalEntities,
                meta,
                loader: () => {
                  ran();
                  if (thrown !== undefined) throw thrown;
                  return emptyList;
                },
                children: [{ index: true, Component: LegalEntitiesIndex }],
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(user, { unavailable }),
  );
  render(<Stub initialEntries={[url]} />, { container: document });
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
  vi.restoreAllMocks();
});

describe("the root loader", () => {
  it("gives the Isolated sidebar the Apps FGA says the User sees", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    grantsOf[administrator.id] = {
      "app:entities": ["can_view"],
      "app:worker": ["can_view"],
    };
    try {
      const { isolation } = await load(administrator);

      expect(isolation?.visibleApps).toEqual(["worker", "entities"]);
    } finally {
      grantsOf[administrator.id] = { "app:entities": ["can_view"] };
      vi.unstubAllEnvs();
    }
  });
});

describe("Planned Maintenance in the root loader", () => {
  it("gives the suite's and Entities' own in Isolation, for the banners", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    try {
      expect((await load(administrator)).isolation?.planned).toEqual({
        suite: planned.suite,
        app: planned.apps.entities,
        now: expect.any(Number),
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("gives none in Shell mode, where the Shell shows it", async () => {
    expect((await load(administrator)).isolation?.planned).toBeUndefined();
  });
});

describe("the root route", () => {
  it("shows an Administrator the page", async () => {
    renderRoot({ user: administrator });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Legal Entities" }),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Not permitted" })).toBeNull();
  });

  it("shows anyone else the Not permitted panel, not the page, and runs no page's loader", async () => {
    const ran = vi.fn();
    renderRoot({ user: worker, ran });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(
      screen.getByText("You don’t have access to this in Entities."),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Legal Entities" }),
    ).toBeNull();
    expect(ran).not.toHaveBeenCalled();
  });

  it("shows anyone else the panel for a missing page too", async () => {
    renderRoot({ user: worker, thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(screen.queryByText("Not found")).toBeNull();
  });

  it("says Entities couldn't check access, with a retry, when FGA is unavailable", async () => {
    renderRoot({ user: administrator, unavailable: true });

    expect(
      await screen.findByRole("heading", {
        name: "Entities couldn’t check your access",
      }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Not permitted" })).toBeNull();
  });

  it("shows an Administrator a missing page as the Not found status page, without a top bar", async () => {
    renderRoot({ user: administrator, thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Legal Entities" }),
    ).toBeVisible();
    expect(screen.getByText("Not found")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to Legal Entities" }),
    ).toHaveAttribute("href", "/");
    expect(screen.queryByRole("banner")).toBeNull();
  });

  it("shows an Administrator a server error as the Something went wrong status page, without a top bar", async () => {
    renderRoot({ user: administrator, thrown: data(null, { status: 500 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Legal Entities" }),
    ).toBeVisible();
    expect(screen.getByText("Something went wrong")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to Legal Entities" }),
    ).toHaveAttribute("href", "/");
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByRole("banner")).toBeNull();
  });
});

describe("the App gate", () => {
  /** The gate's answer for `user` at `path`: what it throws, or `next`'s. */
  async function gateAt(
    path: string,
    user: User,
    options?: { unavailable?: boolean },
  ) {
    const url = new URL(path, "https://entities.test");
    try {
      return await gate(
        {
          request: new Request(url),
          url,
          context: requestContext(user, options),
          params: {},
        } as unknown as Parameters<typeof gate>[0],
        async () => new Response("the page"),
      );
    } catch (thrown) {
      return thrown;
    }
  }

  it("lets in a User FGA allows can_view on app:entities", async () => {
    const answer = (await gateAt("/entities", administrator)) as Response;

    expect(await answer.text()).toBe("the page");
  });

  it("refuses anyone else with a 403", async () => {
    expect(await gateAt("/entities", worker)).toMatchObject({
      init: { status: 403 },
    });
  });

  it("answers 503 when FGA can't be reached", async () => {
    expect(
      await gateAt("/entities", administrator, { unavailable: true }),
    ).toMatchObject({ init: { status: 503 } });
  });

  it("lets /auth/* through without asking, as signing in has no User yet", async () => {
    const answer = (await gateAt("/auth/callback", worker, {
      unavailable: true,
    })) as Response;

    expect(await answer.text()).toBe("the page");
  });
});
