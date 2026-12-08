import { testDb } from "@poc/db/testing";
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

import type { DB } from "../db/types.ts";
import {
  createHolidaysData,
  holidaysDataContext,
} from "./data/holidays.server";
import App, { ErrorBoundary, Layout, loader } from "./root";
import Countries, { loader as countriesLoader, meta } from "./routes/countries";
import CountriesIndex from "./routes/countries-index";

const db = await testDb<DB>();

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

/** A request's context, as the root middleware leaves it for `user`. */
function requestContext(user: User) {
  const context = new RouterContextProvider();
  context.set(userContext, user);
  context.set(impersonationContext, impersonation);
  context.set(holidaysDataContext, createHolidaysData(db, user));
  return context;
}

function load(user: User) {
  return loader({
    request: new Request("https://holidays.test/"),
    context: requestContext(user),
    params: {},
  } as unknown as Parameters<typeof loader>[0]);
}

/**
 * The root route, for `user`, around Holidays' page, or a page that throws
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
            Component: Countries,
            meta,
            loader: (args: Parameters<typeof countriesLoader>[0]) => {
              if (thrown !== undefined) throw thrown;
              return countriesLoader(args);
            },
            children: [{ index: true, Component: CountriesIndex }],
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
  vi.restoreAllMocks();
});

describe("the root loader", () => {
  it("permits an Administrator, and no one else", () => {
    expect(load(administrator).permitted).toBe(true);
    expect(load(worker).permitted).toBe(false);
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

  it("shows anyone else the Not permitted panel, not the page", async () => {
    renderRoot({ user: worker });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(
      screen.getByText("Only Administrators can use Holidays."),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Holidays" })).toBeNull();
  });

  it("shows anyone else the panel for a missing page too", async () => {
    renderRoot({ user: worker, thrown: data(null, { status: 404 }) });

    expect(
      await screen.findByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "404" })).toBeNull();
  });

  it("says a missing page couldn't be found, to an Administrator", async () => {
    renderRoot({ user: administrator, thrown: data(null, { status: 404 }) });

    expect(await screen.findByRole("heading", { name: "404" })).toBeVisible();
  });
});
