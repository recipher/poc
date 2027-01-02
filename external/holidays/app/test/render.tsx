import { overTheNetwork, withServer } from "@poc/ui/react-router.testing";
import { fireEvent, render, screen, within } from "@testing-library/react";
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
import { TestRoot } from "./test-root";

/**
 * Renders Holidays' pages at `url`, with `data` in the router context as
 * the root middleware leaves it. `server`, if given, answers the forms'
 * server actions in place of the real ones. `yearArrives` holds each load of a
 * Country's year until it settles.
 */
export function renderAt(
  url: string,
  data: HolidaysData,
  {
    server,
    yearArrives,
  }: { server?: () => never; yearArrives?: () => Promise<void> } = {},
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
                    loader: async (
                      args: Parameters<typeof countryYearLoader>[0],
                    ) => {
                      await yearArrives?.();
                      return countryYearLoader(args);
                    },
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

export const pressBack = () =>
  fireEvent.click(screen.getByTestId("browser-back"));

/**
 * Whether `button` has been enabled again since it was first disabled, as a second
 * press would then save twice.
 */
export function watchEnabledAgain(button: HTMLElement) {
  let wasDisabled = false;
  let again = false;
  new MutationObserver(() => {
    const disabled = button.hasAttribute("disabled");
    if (wasDisabled && !disabled) again = true;
    wasDisabled ||= disabled;
  }).observe(button, { attributes: true, attributeFilter: ["disabled"] });
  return () => ({ wasDisabled, again });
}

/** A Country's year, beside the Countries. */
export const holidaysColumn = () =>
  within(screen.getByRole("region", { name: "Holidays" }));

/** Its rows, as their text. */
export const rows = () =>
  [
    ...screen
      .getByRole("region", { name: "Holidays" })
      .querySelectorAll("[data-row]"),
  ].map((row) => row.textContent);

/** Opens what narrows the year, and adds to it. */
export async function openFilters() {
  fireEvent.click(holidaysColumn().getByRole("button", { name: /^Filter/ }));
  return within(await screen.findByRole("dialog", { name: "Filter Holidays" }));
}
