import { newId } from "@poc/db";
import { type Grants, fakeAsker } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { cleanup, render, screen, within } from "@testing-library/react";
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
import type { Insertable } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB, Syncs } from "../db/types.ts";
import {
  createHolidaysData,
  holidaysDataContext,
} from "./data/holidays.server";
import { fgaContext } from "./lib/fga.server";
import App, { ErrorBoundary, Layout, loader, middleware } from "./root";
import Countries, { loader as countriesLoader, meta } from "./routes/countries";
import CountriesIndex from "./routes/countries-index";
import Sections from "./routes/sections";
import Sync, { loader as syncLoader } from "./routes/sync";
import WorkingWeeksTab, {
  loader as workingWeeksLoader,
} from "./routes/working-weeks-grid";

// The whole suite's Maintenance is planned (ADR 0054), and Holidays' own, and
// Worker's, which Holidays doesn't show. Read as Holidays' sign-in is made, so
// set before.
const { planned } = vi.hoisted(() => {
  const planned = {
    suite: { at: "2030-06-01T18:00:00Z", message: "Upgrading Aurora." },
    apps: {
      holidays: { at: "2030-05-01T09:00:00Z", until: "2030-05-01T10:00:00Z" },
      worker: { at: "2030-05-02T09:00:00Z" },
    },
  };
  process.env.POC_MAINTENANCE = JSON.stringify({ planned });
  return { planned };
});

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const administrator = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

const worker = { ...administrator, id: "auth0|bob", name: "Bob" };

type User = typeof administrator;

/** What FGA grants each User: alice may view Holidays, and Bob nothing. */
const grantsOf: Record<string, Grants> = {
  [administrator.id]: { "app:holidays": ["can_view"] },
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
  context.set(holidaysDataContext, createHolidaysData(db, user));
  context.set(fgaContext, fakeAsker(grantsOf[user.id] ?? {}, { unavailable }));
  return context;
}

function load(user: User, options?: { unavailable?: boolean }) {
  return loader({
    request: new Request("https://holidays.test/"),
    context: requestContext(user, options),
    params: {},
  } as unknown as Parameters<typeof loader>[0]);
}

/** The root's App gate: last in its middleware. */
const gate = middleware.at(-1)!;

/**
 * The root route at `url` (`/` by default), for `user`, gated as the root's
 * middleware gates it, around Holidays' page, or a page that throws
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
            Component: Sections,
            children: [
              {
                Component: Countries,
                meta,
                loader: (args: Parameters<typeof countriesLoader>[0]) => {
                  ran();
                  if (thrown !== undefined) throw thrown;
                  return countriesLoader(args);
                },
                children: [
                  { index: true, Component: CountriesIndex },
                  { path: "/sync", Component: Sync, loader: syncLoader },
                ],
              },
              {
                path: "/working-weeks",
                Component: WorkingWeeksTab,
                loader: (args: Parameters<typeof workingWeeksLoader>[0]) => {
                  ran();
                  return workingWeeksLoader(args);
                },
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
      "app:holidays": ["can_view"],
      "app:worker": ["can_view"],
    };
    try {
      const { isolation } = await load(administrator);

      expect(isolation?.visibleApps).toEqual(["worker", "holidays"]);
    } finally {
      grantsOf[administrator.id] = { "app:holidays": ["can_view"] };
      vi.unstubAllEnvs();
    }
  });
});

describe("Planned Maintenance in the root loader", () => {
  it("gives the suite's and Holidays' own in Isolation, for the banners", async () => {
    vi.stubEnv("POC_ISOLATED", "1");
    try {
      expect((await load(administrator)).isolation?.planned).toEqual({
        suite: planned.suite,
        app: planned.apps.holidays,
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
      await screen.findByRole("heading", { level: 1, name: "Holidays" }),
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
      screen.getByText("Only Administrators can use Holidays."),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Holidays" })).toBeNull();
    expect(ran).not.toHaveBeenCalled();
  });

  it("shows an Administrator the Working weeks, and anyone else the panel, running no loader", async () => {
    const ran = vi.fn();
    renderRoot({ user: worker, url: "/working-weeks", ran });
    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(ran).not.toHaveBeenCalled();
    cleanup();

    renderRoot({ user: administrator, url: "/working-weeks", ran });
    expect(
      await screen.findByRole("table", { name: "Working weeks" }),
    ).toBeVisible();
  });

  it("shows anyone else the panel for a missing page too", async () => {
    renderRoot({ user: worker, thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(screen.queryByText("Not found")).toBeNull();
  });

  it("says Holidays couldn't check access, with a retry, when FGA is unavailable", async () => {
    renderRoot({ user: administrator, unavailable: true });

    expect(
      await screen.findByRole("heading", {
        name: "Holidays couldn’t check your access",
      }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Not permitted" })).toBeNull();
  });

  it("shows an Administrator a missing page as the Not found status page, without a top bar", async () => {
    renderRoot({ user: administrator, thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Holidays" }),
    ).toBeVisible();
    expect(screen.getByText("Not found")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to Holidays" }),
    ).toHaveAttribute("href", "/");
    expect(screen.queryByRole("banner")).toBeNull();
  });

  it("shows an Administrator a server error as the Something went wrong status page, without a top bar", async () => {
    renderRoot({ user: administrator, thrown: data(null, { status: 500 }) });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Holidays" }),
    ).toBeVisible();
    expect(screen.getByText("Something went wrong")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to Holidays" }),
    ).toHaveAttribute("href", "/");
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByRole("banner")).toBeNull();
  });
});

describe("the licence error", () => {
  const jane = {
    id: "auth0|jane",
    name: "Jane Doe",
    email: "jane@example.com",
  };

  /** The day the runs start, early on, so no time zone moves it. */
  const day = new Date("2026-12-08T09:00:00Z");

  beforeEach(async () => {
    await owner.deleteFrom("syncs").execute();
  });

  /**
   * A Sync run of 2026 as Sync's core leaves one, by Jane, `minutes` into
   * `day`, taking a minute: finished cleanly unless `run` says otherwise.
   */
  async function addRun(minutes: number, run: Partial<Insertable<Syncs>> = {}) {
    const startedAt = new Date(day.getTime() + minutes * 60 * 1000);
    await owner
      .insertInto("syncs")
      .values({
        id: newId(),
        year: 2026,
        startedBy: jane,
        startedAt,
        finishedAt: new Date(startedAt.getTime() + 60 * 1000),
        outcome: "finished",
        countriesDone: 249,
        countriesTotal: 249,
        failures: "[]",
        ...run,
      })
      .execute();
  }

  /** A run HolidayAPI stopped, for `reason`, 40 Countries in. */
  const stopped = (reason: "licence" | "key-refused", year = 2026) => ({
    year,
    outcome: "failed" as const,
    reason,
    countriesDone: 40,
  });

  /** The error, once the page has loaded, or null. */
  const shown = async () => {
    await screen.findByRole("heading", { level: 1, name: "Holidays" });
    return screen.queryByRole("alert");
  };

  it("shows while HolidayAPI rejected our licence on the latest finished run, linking to its year on the Sync page", async () => {
    await addRun(0, { year: 2027 });
    await addRun(10, stopped("licence", 2027));
    renderRoot({ user: administrator, url: "/?q=uni&page=2" });

    const alert = await shown();
    expect(alert).toHaveTextContent(
      "HolidayAPI rejected our licence, or our quota ran out, on the last Sync (8 Dec 2026, by Jane Doe). Holidays won’t update until it’s fixed.",
    );
    expect(
      within(alert!).getByRole("link", { name: "See 2027’s Sync" }),
    ).toHaveAttribute("href", "/sync?q=uni&page=2&year=2027");
  });

  it("says when HolidayAPI refused our key", async () => {
    await addRun(0, stopped("key-refused"));
    renderRoot({ user: administrator });

    expect(await shown()).toHaveTextContent(
      "HolidayAPI refused our key on the last Sync (8 Dec 2026, by Jane Doe). Holidays won’t update until it’s fixed.",
    );
  });

  it("shows on the Sync page too", async () => {
    await addRun(0, stopped("licence"));
    renderRoot({ user: administrator, url: "/sync?year=2026" });

    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Synchronize Holidays",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "HolidayAPI rejected our licence",
    );
  });

  it("isn't raised by failed Countries, nor by a run that failed otherwise", async () => {
    await addRun(0, {
      outcome: "finished-with-failures",
      countriesFailed: 1,
      failures: JSON.stringify([{ country: "GB", reason: "source" }]),
    });
    await addRun(10, { outcome: "failed", reason: "other" });
    await addRun(20, { outcome: "failed", reason: "stopped-responding" });
    renderRoot({ user: administrator });

    expect(await shown()).toBeNull();
  });

  it("stays while a later Sync runs, or after one fails otherwise", async () => {
    await addRun(0, stopped("licence"));
    await addRun(10, { outcome: "failed", reason: "other" });
    await addRun(20, { outcome: null, finishedAt: null });
    renderRoot({ user: administrator });

    expect(await shown()).toHaveTextContent("HolidayAPI rejected our licence");
  });

  it("names the latest stopped run, of whichever year", async () => {
    await addRun(0, stopped("licence", 2027));
    await addRun(10, stopped("key-refused", 2025));
    renderRoot({ user: administrator });

    const alert = await shown();
    expect(alert).toHaveTextContent("HolidayAPI refused our key");
    expect(within(alert!).getByRole("link")).toHaveAttribute(
      "href",
      "/sync?year=2025",
    );
  });

  it.each([
    ["finished", "finished"],
    ["finished with failed Countries", "finished-with-failures"],
  ] as const)(
    "is cleared by a later run that %s, of any year",
    async (_, outcome) => {
      await addRun(0, stopped("licence"));
      await addRun(10, { year: 2027, outcome });
      renderRoot({ user: administrator });

      expect(await shown()).toBeNull();
    },
  );

  it("isn't shown to anyone else, who sees only the Not permitted panel", async () => {
    await addRun(0, stopped("licence"));
    renderRoot({ user: worker });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
