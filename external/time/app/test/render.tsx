import { fgaContext } from "@poc/fga/react-router.server";
import type { Asker } from "@poc/fga";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import { render, screen } from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";

import { timeDataContext, type TimeData } from "../data/workers.server";
import NotFound, { loader as notFoundLoader } from "../routes/not-found";
import Worker, { loader as workerLoader } from "../routes/worker";
import Workers, { loader as workersLoader, meta } from "../routes/workers";
import WorkersIndex from "../routes/workers-index";
import { loader as workersRedirectLoader } from "../routes/workers-redirect";
import { TestRoot, TestRootError } from "./test-root";

/**
 * Renders Time's pages at `url`, as `app/routes.ts` lays them out, with
 * `data` in the router context as the root middleware leaves it. `grants`
 * are what FGA grants the User, who is past the App gate: an
 * Administrator's unless given. With `unavailable`, FGA doesn't answer.
 * `asker`, if given, answers in their place, to watch what's asked.
 * `shellOrigin`, if given, is the Shell's origin, as the root loader gives
 * it when framed; without it, the page is as in Isolation.
 */
export function renderAt(
  url: string,
  data: TimeData,
  {
    grants = administratorGrants(),
    unavailable = false,
    asker = fakeAsker(grants, { unavailable }),
    shellOrigin,
  }: {
    grants?: Grants;
    unavailable?: boolean;
    asker?: Asker;
    shellOrigin?: string;
  } = {},
) {
  const context = new RouterContextProvider();
  context.set(timeDataContext, data);
  context.set(fgaContext, asker);
  const Stub = createRoutesStub(
    [
      {
        id: "root",
        loader: () => ({ shellOrigin }),
        Component: TestRoot,
        ErrorBoundary: TestRootError,
        children: [
          {
            Component: Workers,
            loader: workersLoader,
            meta,
            children: [
              { index: true, Component: WorkersIndex },
              {
                path: "workers/:id",
                Component: Worker,
                loader: workerLoader,
              },
            ],
          },
          { path: "workers", loader: workersRedirectLoader },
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
