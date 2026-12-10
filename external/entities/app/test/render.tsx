import { render, screen } from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";

import {
  entitiesDataContext,
  type EntitiesData,
} from "../data/legal-entities.server";
import { loader as homeLoader } from "../routes/home";
import LegalEntities, {
  loader as legalEntitiesLoader,
  meta,
} from "../routes/legal-entities";
import LegalEntitiesIndex from "../routes/legal-entities-index";
import LegalEntity, {
  ErrorBoundary as LegalEntityError,
  loader as legalEntityLoader,
} from "../routes/legal-entity";
import LegalEntityDetails from "../routes/legal-entity-details";
import NotFound, { loader as notFoundLoader } from "../routes/not-found";
import Sections from "../routes/sections";
import { TestRoot } from "./test-root";

/**
 * Renders Entities' pages at `url`, as `app/routes.ts` lays them out, with
 * `data` in the router context as the root middleware leaves it.
 */
export function renderAt(url: string, data: EntitiesData) {
  const context = new RouterContextProvider();
  context.set(entitiesDataContext, data);
  const Stub = createRoutesStub(
    [
      {
        Component: TestRoot,
        ErrorBoundary: () => <h1>Error page</h1>,
        children: [
          { index: true, loader: homeLoader },
          {
            Component: Sections,
            children: [
              {
                path: "/entities",
                Component: LegalEntities,
                loader: legalEntitiesLoader,
                meta,
                children: [
                  { index: true, Component: LegalEntitiesIndex },
                  {
                    path: ":id",
                    Component: LegalEntity,
                    ErrorBoundary: LegalEntityError,
                    loader: legalEntityLoader,
                    children: [{ index: true, Component: LegalEntityDetails }],
                  },
                ],
              },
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

/** Where the page is now, path and search. */
export const location = () => screen.getByTestId("location").textContent;

/**
 * Which of the breakpoints `element` shows at, from its classes: below
 * `md` (`sm`), from `md` and from `lg`. jsdom applies no media queries, so
 * this reads the Tailwind classes the layout gives it.
 */
export function shownAt(element: HTMLElement) {
  const classes = element.className.split(/\s+/);
  const shows = (prefix: string, previous: boolean) =>
    classes.some((c) => c === `${prefix}flex` || c === `${prefix}block`)
      ? true
      : classes.includes(`${prefix}hidden`)
        ? false
        : previous;
  const sm = !classes.includes("hidden");
  const md = shows("md:", sm);
  const lg = shows("lg:", md);
  return { sm, md, lg };
}
