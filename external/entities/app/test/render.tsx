import { render, screen } from "@testing-library/react";
import { createRoutesStub } from "react-router";

import { loader as homeLoader } from "../routes/home";
import LegalEntities, { meta } from "../routes/legal-entities";
import LegalEntitiesIndex from "../routes/legal-entities-index";
import NotFound, { loader as notFoundLoader } from "../routes/not-found";
import Sections from "../routes/sections";
import { TestRoot } from "./test-root";

/** Renders Entities' pages at `url`, as `app/routes.ts` lays them out. */
export function renderAt(url: string) {
  const Stub = createRoutesStub([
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
              meta,
              children: [{ index: true, Component: LegalEntitiesIndex }],
            },
          ],
        },
        { path: "*", Component: NotFound, loader: notFoundLoader },
      ],
    },
  ] as Parameters<typeof createRoutesStub>[0]);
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
