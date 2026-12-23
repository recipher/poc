import { userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import type { Asker } from "@poc/fga";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { render, screen } from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";

import Home, { loader as homeLoader } from "../routes/home";
import NotFound, { loader as notFoundLoader } from "../routes/not-found";
import PayGroups from "../routes/pay-groups";
import PayRuns from "../routes/pay-runs";
import Sections from "../routes/sections";
import { TestRoot, TestRootError } from "./test-root";

/** What `renderAt` and `contextOf` take. */
export interface RenderOptions {
  email?: string;
  grants?: Grants;
  unavailable?: boolean;
  asker?: Asker;
}

/**
 * The router context Track's root middleware leaves a request, as
 * `renderAt` says of its options: for calling a loader or action directly.
 */
export function contextOf({
  grants = administratorGrants(),
  unavailable = false,
  asker = fakeAsker(grants, { unavailable }),
  email = "someone@example.com",
}: RenderOptions = {}) {
  const context = new RouterContextProvider();
  context.set(fgaContext, asker);
  context.set(userContext, { id: "auth0|user", name: "A User", email });
  return context;
}

/**
 * Renders Track's pages at `url`, as `app/routes.ts` lays them out, with
 * the router context as the root middleware leaves it. `grants` are what
 * FGA grants the User, who is past the App gate: an Administrator's unless
 * given, signed in with `email`. With `unavailable`, FGA doesn't answer.
 * `asker`, if given, answers in their place, to watch what's asked.
 */
export function renderAt(url: string, options: RenderOptions = {}) {
  const context = contextOf(options);
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        Component: TestRoot,
        ErrorBoundary: TestRootError,
        children: [
          { index: true, Component: Home, loader: homeLoader },
          {
            Component: Sections,
            children: [
              { path: "pay-runs", Component: PayRuns },
              { path: "pay-groups", Component: PayGroups },
            ],
          },
          { path: "*", Component: NotFound, loader: notFoundLoader },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    context,
  );
  render(<Stub initialEntries={[url]} />);
}

/** The address the page is at. */
export const location = () => screen.getByTestId("location").textContent;
