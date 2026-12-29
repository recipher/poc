import { render, screen } from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";

import {
  holidaysDataContext,
  type HolidaysData,
} from "../data/holidays.server";
import CountryYear, {
  ErrorBoundary as CountryYearError,
  loader as countryYearLoader,
} from "../routes/country-year";
import Countries, { loader as countriesLoader } from "../routes/countries";
import CountriesIndex from "../routes/countries-index";
import { loader as countryLoader } from "../routes/country";
import Holiday, {
  action as holidayAction,
  clientAction as holidayClientAction,
  ErrorBoundary as HolidayError,
  loader as holidayLoader,
} from "../routes/holiday";
import HolidayEdit, {
  action as editAction,
  clientAction as editClientAction,
  loader as editLoader,
} from "../routes/holiday-edit";
import HolidayChanges, {
  loader as changesLoader,
} from "../routes/holiday-changes";
import HolidayDetails from "../routes/holiday-details";
import HolidayNew, {
  action as newAction,
  clientAction as newClientAction,
  loader as newLoader,
} from "../routes/holiday-new";
import Sections from "../routes/sections";
import Sync, {
  action as syncAction,
  clientAction as syncClientAction,
  loader as syncLoader,
} from "../routes/sync";
import WorkingWeeks from "../routes/working-weeks";
import WorkingWeeksChanges, {
  loader as workingWeeksChangesLoader,
} from "../routes/working-weeks-changes";
import WorkingWeeksTab, {
  action as workingWeeksAction,
  clientAction as workingWeeksClientAction,
  loader as workingWeeksLoader,
} from "../routes/working-weeks-grid";
import { overTheNetwork, withServer } from "./server-action";
import { TestRoot } from "./test-root";

/**
 * Renders Holidays' pages at `url`, with `data` in the router context as
 * the root middleware leaves it. `server`, if given, answers the forms'
 * server actions in place of the real ones.
 */
export function renderAt(
  url: string,
  data: HolidaysData,
  { server }: { server?: () => never } = {},
) {
  const context = new RouterContextProvider();
  context.set(holidaysDataContext, data);
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        Component: TestRoot,
        ErrorBoundary: () => <h1>Error page</h1>,
        children: [
          {
            Component: Sections,
            children: [
              {
                Component: Countries,
                loader: countriesLoader,
                children: [
                  { index: true, Component: CountriesIndex },
                  { path: "/countries/:country", loader: countryLoader },
                  {
                    path: "/countries/:country/:year",
                    Component: CountryYear,
                    ErrorBoundary: CountryYearError,
                    loader: countryYearLoader,
                    children: [
                      {
                        path: "holidays/new",
                        Component: HolidayNew,
                        loader: newLoader,
                        action: withServer(
                          newClientAction,
                          server ?? newAction,
                        ),
                      },
                      {
                        path: "holidays/:id",
                        Component: Holiday,
                        ErrorBoundary: HolidayError,
                        // Slow, so a form sees its redirect load here.
                        loader: overTheNetwork(holidayLoader),
                        action: withServer(
                          holidayClientAction,
                          server ?? holidayAction,
                        ),
                        children: [
                          { index: true, Component: HolidayDetails },
                          {
                            path: "changes",
                            Component: HolidayChanges,
                            loader: changesLoader,
                          },
                        ],
                      },
                      {
                        path: "holidays/:id/edit",
                        Component: HolidayEdit,
                        ErrorBoundary: HolidayError,
                        loader: editLoader,
                        action: withServer(
                          editClientAction,
                          server ?? editAction,
                        ),
                      },
                    ],
                  },
                  {
                    path: "/sync",
                    Component: Sync,
                    loader: syncLoader,
                    action: withServer(syncClientAction, server ?? syncAction),
                  },
                ],
              },
              {
                Component: WorkingWeeks,
                children: [
                  {
                    path: "/working-weeks",
                    Component: WorkingWeeksTab,
                    loader: workingWeeksLoader,
                    action: withServer(
                      workingWeeksClientAction,
                      server ?? workingWeeksAction,
                    ),
                  },
                  {
                    path: "/working-weeks/changes",
                    Component: WorkingWeeksChanges,
                    loader: workingWeeksChangesLoader,
                  },
                ],
              },
            ],
          },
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
