import { render, screen, waitFor } from "@testing-library/react";
import { userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import type { Grants } from "@poc/fga/testing";
import {
  createMemoryRouter,
  Outlet,
  RouterContextProvider,
  RouterProvider,
} from "react-router";
import { expect, vi } from "vitest";

import {
  createDashboardData,
  dashboardDataContext,
} from "../data/dashboard.server";
import { auth } from "../lib/auth.server";
import { testFga } from "./fga";
import { homeRoutes } from "./home-routes";

export const user = {
  id: "auth0|lucy",
  name: "Lucy Fraser",
  email: "lucy@example.com",
};

export interface RenderOptions {
  search?: string;
  silent?: Parameters<typeof testFga>[2];
  /** The Apps under Maintenance, by slug. */
  maintenance?: string[];
}

/**
 * Home at `search`, over the Copies in `db`, for the User with `grants`, as
 * each request asks FGA for them.
 */
export async function renderSectionsHome(
  db: Parameters<typeof createDashboardData>[0],
  grants: Grants,
  { search = "", silent = [], maintenance = [] }: RenderOptions = {},
) {
  vi.spyOn(auth.maintenance, "apps").mockResolvedValue(
    Object.fromEntries(
      maintenance.map((slug) => [slug, { since: "2027-06-10T09:00:00Z" }]),
    ),
  );
  const fga = testFga(user.email, grants, silent);
  const router = createMemoryRouter(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        path: "/",
        loader: () => ({ shellOrigin: "https://shell.example" }),
        element: <Outlet />,
        children: homeRoutes,
      },
    ],
    {
      initialEntries: [`/${search}`],
      getContext() {
        const context = new RouterContextProvider();
        context.set(userContext, user);
        context.set(fgaContext, fga.asker());
        context.set(dashboardDataContext, createDashboardData(db));
        return context;
      },
    },
  );
  render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { name: "Home" });
  return { fga, router };
}

/** The same, once Time has answered. */
export async function renderAnsweredHome(
  ...args: Parameters<typeof renderSectionsHome>
) {
  const home = await renderSectionsHome(...args);
  await waitFor(() =>
    expect(screen.queryByText("Loading…")).not.toBeInTheDocument(),
  );
  return home;
}
