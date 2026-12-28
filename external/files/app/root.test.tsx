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

import { filesDb } from "./lib/db.server";
import { fgaContext } from "./lib/fga.server";
import App, { ErrorBoundary, Layout, loader, middleware } from "./root";

// The whole suite's Maintenance is planned (ADR 0054), and Files' own, and
// Entities', which Files doesn't show. Read as Files' sign-in is made, so
// set before.
const { planned } = vi.hoisted(() => {
  const planned = {
    suite: { at: "2030-06-01T18:00:00Z", message: "Upgrading Aurora." },
    apps: {
      files: { at: "2030-05-01T09:00:00Z", until: "2030-05-01T10:00:00Z" },
      entities: { at: "2030-05-02T09:00:00Z" },
    },
  };
  process.env.POC_MAINTENANCE = JSON.stringify({ planned });
  return { planned };
});

// Files' database is this file's copy.
vi.mock("./lib/db.server", async () => {
  const { testDb } = await import("@poc/db/testing");
  const db = await testDb();
  return { filesDb: () => db };
});

const administrator = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

const stranger = { ...administrator, id: "auth0|bob", name: "Bob" };

type User = typeof administrator;

/** What FGA grants each User: alice may view Files, and Bob nothing. */
const grantsOf: Record<string, Grants> = {
  [administrator.id]: { "app:files": ["can_view"] },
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
    request: new Request("https://files.test/"),
    context: requestContext(user, options),
    params: {},
  } as unknown as Parameters<typeof loader>[0]);
}

/** The root's App gate, then what keeps whoever it lets in: its last two. */
const gate = middleware.at(-2)!;
const recordsUse = middleware.at(-1)!;

/**
 * The root route at `url` (`/` by default), for `user`, gated as the
 * root's middleware gates it, around Files' page, or a page that throws
 * `thrown`. `ran` hears each time the page's loader runs.
 */
function renderRoot({
  user,
  thrown,
  url = "/",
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
            index: true,
            Component: () => <h1>The page</h1>,
            loader: () => {
              ran();
              if (thrown !== undefined) throw thrown;
              return null;
            },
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
      "app:files": ["can_view"],
      "app:entities": ["can_view"],
    };
    try {
      const { isolation } = await load(administrator);

      expect(isolation?.visibleApps).toEqual(["entities", "files"]);
    } finally {
      grantsOf[administrator.id] = { "app:files": ["can_view"] };
      vi.unstubAllEnvs();
    }
  });
});

describe("Planned Maintenance in the root loader", () => {
  it("gives the suite's and Files' own in Isolation, for the banners", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    try {
      expect((await load(administrator)).isolation?.planned).toEqual({
        suite: planned.suite,
        app: planned.apps.files,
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
  it("shows a User FGA lets in the page", async () => {
    renderRoot({ user: administrator });

    expect(
      await screen.findByRole("heading", { level: 1, name: "The page" }),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Not permitted" })).toBeNull();
  });

  it("shows anyone else the Not permitted panel, with Files' reason, not the page, and runs no page's loader", async () => {
    const ran = vi.fn();
    renderRoot({ user: stranger, ran });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(
      screen.getByText("You don’t have access to this in Files."),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "The page" })).toBeNull();
    expect(ran).not.toHaveBeenCalled();
  });

  it("shows anyone else the panel for a missing page too", async () => {
    renderRoot({ user: stranger, thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(screen.queryByText("Not found")).toBeNull();
  });

  it("says Files couldn't check access, with a retry, when FGA is unavailable", async () => {
    renderRoot({ user: administrator, unavailable: true });

    expect(
      await screen.findByRole("heading", {
        name: "Files couldn’t check your access",
      }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Not permitted" })).toBeNull();
  });

  it("shows a User FGA lets in a server error as the Something went wrong status page", async () => {
    renderRoot({ user: administrator, thrown: data(null, { status: 500 }) });

    expect(await screen.findByText("Something went wrong")).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to Files" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});

describe("the App gate", () => {
  /** The gate's answer for `user` at `path`: what it throws, or `next`'s. */
  async function gateAt(
    path: string,
    user: User,
    options?: { unavailable?: boolean },
  ) {
    const url = new URL(path, "https://files.test");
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

  it("lets in a User FGA allows can_view on app:files", async () => {
    const answer = (await gateAt("/", administrator)) as Response;

    expect(await answer.text()).toBe("the page");
  });

  it("refuses anyone else with a 403", async () => {
    expect(await gateAt("/", stranger)).toMatchObject({
      init: { status: 403 },
    });
  });

  it("answers 503 when FGA can't be reached", async () => {
    expect(
      await gateAt("/", administrator, { unavailable: true }),
    ).toMatchObject({ init: { status: 503 } });
  });

  it("lets /auth/* through without asking, as signing in has no User yet", async () => {
    const answer = (await gateAt("/auth/callback", stranger, {
      unavailable: true,
    })) as Response;

    expect(await answer.text()).toBe("the page");
  });
});

describe("the people who have used Files", () => {
  /** Asks for `path` as `user`, through the gate and what keeps its User. */
  async function ask(path: string, user: User) {
    const url = new URL(path, "https://files.test");
    const args = {
      request: new Request(url),
      url,
      context: requestContext(user),
      params: {},
    } as unknown as Parameters<typeof gate>[0];
    const page = async () => new Response("the page");
    return gate(args, async () => (await recordsUse(args, page)) as Response);
  }

  const people = () =>
    filesDb().selectFrom("people").select(["id", "email"]).execute();

  it("are those the gate lets in, not those it refuses or who are signing in", async () => {
    await expect(ask("/", stranger)).rejects.toMatchObject({
      init: { status: 403 },
    });
    await ask("/auth/callback", administrator);
    expect(await people()).toEqual([]);

    await ask("/", administrator);
    expect(await people()).toEqual([
      { id: administrator.id, email: administrator.email },
    ]);
  });
});
