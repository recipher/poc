import { testDb } from "@poc/db/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  createHolidaysData,
  holidaysDataContext,
} from "../data/holidays.server";
import Countries, { loader as countriesLoader } from "./countries";
import CountriesIndex from "./countries-index";
import { loader as countryLoader } from "./country";
import CountryYear, { loader as countryYearLoader } from "./country-year";
import Sections from "./sections";

const db = await testDb<DB>();

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createHolidaysData(db, user);

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(holidaysDataContext, data);
  return context;
}

/**
 * A route that only redirects. React Router renders a route before its
 * loader runs, and warns of an empty page at one without a Component.
 */
const redirects = () => null;

/** When the Countries' rows do. */
let arrives = Promise.resolve();

const routes = [
  {
    HydrateFallback: () => null,
    Component: Sections,
    children: [
      {
        Component: Countries,
        loader: async (args: Parameters<typeof countriesLoader>[0]) => {
          await arrives;
          return countriesLoader(args);
        },
        children: [
          { index: true, Component: CountriesIndex },
          {
            path: "/countries/:country",
            loader: countryLoader,
            Component: redirects,
          },
          {
            path: "/countries/:country/:year",
            Component: CountryYear,
            loader: countryYearLoader,
          },
        ],
      },
    ],
  },
] as Parameters<typeof createRoutesStub>[0];

function renderAt(url: string) {
  const Stub = createRoutesStub(routes, requestContext());
  render(<Stub initialEntries={[url]} />);
}

/** Runs the Country route's loader for `url`, as a request would. */
function loadCountry(url: string) {
  const { pathname } = new URL(url, "https://holidays.test");
  const country = pathname.split("/")[2]!;
  return countryLoader({
    request: new Request(new URL(url, "https://holidays.test")),
    params: { country },
    context: requestContext(),
  } as unknown as Parameters<typeof countryLoader>[0]);
}

const list = () => within(screen.getByRole("region", { name: "Countries" }));
const pager = () => within(list().getByRole("navigation", { name: "Pages" }));
/** The rows' links. */
const rows = () => within(list().getByRole("list")).getAllByRole("link");
const names = () => rows().map((row) => row.textContent);

afterEach(() => {
  vi.useRealTimers();
});

describe("the App header", () => {
  it("opens with Holidays as the page's one h1", async () => {
    renderAt("/countries/gb/2026");
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    expect(screen.getAllByRole("heading", { level: 1 })).toEqual([
      screen.getByRole("heading", { level: 1, name: "Holidays" }),
    ]);
  });

  it("offers Sync as its primary action, keeping the lists' search", async () => {
    renderAt("/?q=uni");
    await screen.findByText("1 to 5 of 5");

    const sync = within(screen.getByRole("banner")).getByRole("link", {
      name: "Sync",
    });
    expect(sync).toHaveAttribute("href", "/sync?q=uni");
    expect(sync).toHaveAttribute("data-variant", "default");
  });

  it("leaves the Countries column labelled, with no heading of its own", async () => {
    renderAt("/");
    await screen.findByText("1 to 10 of 249");

    expect(list().queryByRole("heading")).toBeNull();
    expect(list().queryByRole("link", { name: /Sync/ })).toBeNull();
    expect(
      list().getByRole("searchbox", { name: "Search Countries" }),
    ).toBeInTheDocument();
  });
});

describe("the Countries column", () => {
  it("lists the first 10 of the 249 Countries by English name, each with its flag", async () => {
    renderAt("/");

    expect(await screen.findByText("1 to 10 of 249")).toBeInTheDocument();
    expect(names()).toEqual([
      "Afghanistan",
      "Åland Islands",
      "Albania",
      "Algeria",
      "American Samoa",
      "Andorra",
      "Angola",
      "Anguilla",
      "Antarctica",
      "Antigua & Barbuda",
    ]);
    // Beside the name, the flag is decorative.
    expect(rows()[0]!.querySelector("svg")).not.toBeNull();
    expect(rows()[0]).toHaveAttribute("href", "/countries/af");
  });

  it("asks for a Country beside the list until one is chosen", async () => {
    renderAt("/");

    expect(await screen.findByText("Choose a Country")).toBeInTheDocument();
  });

  it("searches by name, ignoring case", async () => {
    renderAt("/?q=UNITED");
    await screen.findByText("1 to 3 of 3");

    expect(names()).toEqual([
      "United Arab Emirates",
      "United Kingdom",
      "United States",
    ]);
  });

  it("searches by name, ignoring accents", async () => {
    renderAt("/?q=aland");
    await screen.findByText("1 to 2 of 2");

    expect(names()).toEqual(["Åland Islands", "New Zealand"]);
  });

  it.each([["gb"], ["GB"]])(
    "finds a Country by its alpha-2 code, %s",
    async (q) => {
      renderAt(`/?q=${q}`);
      await screen.findByText("1 to 1 of 1");

      expect(names()).toEqual(["United Kingdom"]);
    },
  );

  it("puts the Country whose code it is before those whose names contain it", async () => {
    renderAt("/?q=de");
    await screen.findByText("1 to 6 of 6");

    expect(names()).toEqual([
      "Germany",
      "Bangladesh",
      "Cape Verde",
      "Denmark",
      "Guadeloupe",
      "Sweden",
    ]);
  });

  it("says when nothing matches, with no pages, and offers to clear the search", async () => {
    renderAt("/?q=atlantis&size=5");

    expect(await screen.findByText("No Countries match")).toBeInTheDocument();
    expect(
      screen.getByText("You searched for “atlantis”."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Pages" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

    expect(await screen.findByText("1 to 5 of 249")).toBeInTheDocument();
  });

  it("searches from the box, starting again at the first page, keeping the size", async () => {
    renderAt("/?page=3&size=5");
    await screen.findByText("11 to 15 of 249");

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "united" },
    });
    fireEvent.submit(list().getByRole("search"));

    await waitFor(() =>
      expect(names()).toEqual([
        "United Arab Emirates",
        "United Kingdom",
        "United States",
      ]),
    );
    expect(rows()[0]).toHaveAttribute("href", "/countries/ae?q=united&size=5");
  });
});

describe("the Countries column while a search loads", () => {
  it("keeps the old rows, which open with the new search, and says it's loading", async () => {
    renderAt("/?size=5");
    await screen.findByText("1 to 5 of 249");
    let resolve = () => {};
    arrives = new Promise((done) => (resolve = done));

    fireEvent.change(list().getByRole("searchbox"), {
      target: { value: "united" },
    });
    fireEvent.submit(list().getByRole("search"));

    expect(await list().findByText("Loading Countries…")).toBeInTheDocument();
    expect(rows()[0]).toHaveTextContent("Afghanistan");
    expect(rows()[0]).toHaveAttribute("href", "/countries/af?q=united&size=5");

    resolve();
    expect(await screen.findByText("1 to 3 of 3")).toBeInTheDocument();
  });
});

describe("the Countries column's pages", () => {
  it("pages as Worker's list does, keeping the search on Previous and Next", async () => {
    renderAt("/?q=a&page=2");

    expect(await screen.findByText(/^11 to 20 of/)).toBeInTheDocument();
    expect(
      pager().getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", "/?q=a");
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?q=a&page=3",
    );
  });

  it("shows the size asked for", async () => {
    renderAt("/?size=50");

    expect(await screen.findByText("1 to 50 of 249")).toBeInTheDocument();
    expect(rows()).toHaveLength(50);
  });

  it("shows the last page for a page past the end", async () => {
    renderAt("/?page=99");

    expect(await screen.findByText("241 to 249 of 249")).toBeInTheDocument();
    expect(names()).toEqual([
      "Vanuatu",
      "Vatican City",
      "Venezuela",
      "Vietnam",
      "Wallis & Futuna",
      "Western Sahara",
      "Yemen",
      "Zambia",
      "Zimbabwe",
    ]);
  });

  it("keeps the search and page on each Country's link, and while a Country is open", async () => {
    renderAt("/?q=a&page=2&size=5");
    await screen.findByText(/^6 to 10 of/);

    for (const row of rows()) {
      expect(row.getAttribute("href")).toMatch(
        /^\/countries\/[a-z]{2}\?q=a&page=2&size=5$/,
      );
    }

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
    fireEvent.click(rows()[0]!);

    await screen.findByRole("heading", { level: 2 });
    await waitFor(() =>
      expect(rows()[0]).toHaveAttribute("aria-current", "page"),
    );
    expect(pager().getByText(/^6 to 10 of/)).toBeInTheDocument();
    expect(pager().getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/countries\/[a-z]{2}\/2026\?q=a&page=3&size=5$/),
    );
  });

  it("keeps the open Country's year on every Country's link", async () => {
    renderAt("/countries/gb/2027?q=a");
    await screen.findByRole("heading", { level: 2, name: /United Kingdom/ });

    for (const row of rows()) {
      expect(row.getAttribute("href")).toMatch(
        /^\/countries\/[a-z]{2}\/2027\?q=a$/,
      );
    }
  });
});

describe("a Country", () => {
  it("opens on the current year in UTC, lowercasing its code and keeping the search", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Still 2026 an hour west of Greenwich, but 2027 in UTC.
    vi.setSystemTime(new Date("2026-12-31T23:30:00-01:00"));

    const response = (await loadCountry("/countries/GB?q=gb&page=1")) as
      Response | undefined;

    expect(response?.status).toBe(302);
    expect(response?.headers.get("Location")).toBe(
      "/countries/gb/2027?q=gb&page=1",
    );
  });

  it("shows the Country's name and year once chosen", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
    renderAt("/countries/gb?q=gb");

    expect(
      await screen.findByRole("heading", { level: 2, name: "United Kingdom" }),
    ).toBeInTheDocument();
    expect(screen.getByText("2026")).toBeInTheDocument();
    expect(rows()[0]).toHaveAttribute("aria-current", "page");
  });

  it("is a 404 for a code that isn't a Country", () => {
    let thrown: unknown;
    try {
      loadCountry("/countries/xx");
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toMatchObject({ init: { status: 404 } });
  });
});
