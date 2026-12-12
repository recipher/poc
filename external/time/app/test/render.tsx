import { fgaContext } from "@poc/fga/react-router.server";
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
 */
export function renderAt(
  url: string,
  data: TimeData,
  {
    grants = administratorGrants(),
    unavailable = false,
  }: { grants?: Grants; unavailable?: boolean } = {},
) {
  const context = new RouterContextProvider();
  context.set(timeDataContext, data);
  context.set(fgaContext, fakeAsker(grants, { unavailable }));
  const Stub = createRoutesStub(
    [
      {
        id: "root",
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
