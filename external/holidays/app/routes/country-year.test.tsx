import { testDb } from "@poc/db/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import { location, renderAt, shownAt } from "../test/render";
import { loader as countryYearLoader } from "./country-year";
import { holidaysDataContext } from "../data/holidays.server";
import { RouterContextProvider } from "react-router";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: ["administrator"],
};
const data = createHolidaysData(db, user);

// The United Kingdom's 2026, added out of order, with one Synced from
// HolidayAPI and Corrected since; one in 2024; Germany's in 2026.
await data.addHoliday("GB", 2026, {
  name: "Christmas Day",
  date: "2026-12-25",
  observed: null,
});
await data.addHoliday("GB", 2026, {
  name: "New Year's Day",
  date: "2026-01-01",
  observed: null,
});
await owner
  .insertInto("holidays")
  .values({
    id: "01KC0000000000000000000000",
    country: "GB",
    year: 2026,
    name: "Early May Bank Holiday",
    date: "2026-05-04",
    uuid: "4a3b5e2c-0000-4000-8000-000000000001",
    syncedName: "May Day",
    syncedDate: "2026-05-04",
    syncedRegions: [],
    syncedListed: true,
    corrected: true,
    createdBy: { id: "system", name: "System", email: "" },
    updatedBy: user,
  })
  .execute();
await data.addHoliday("GB", 2024, {
  name: "Boxing Day",
  date: "2024-12-26",
  observed: null,
});
await data.addHoliday("DE", 2026, {
  name: "Tag der Deutschen Einheit",
  date: "2026-10-03",
  observed: null,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

const holidaysColumn = () =>
  screen.getByRole("region", { name: "United Kingdom" });
const countriesColumn = () => screen.getByRole("region", { name: "Holidays" });
/** The Holidays column's rows. */
const rows = () =>
  within(within(holidaysColumn()).getByRole("list", { name: "Holidays" }))
    .getAllByRole("listitem")
    .map((row) => row.textContent);

/** Runs the Country-and-year route's loader for `url`, as a request would. */
async function load(url: string) {
  const [, , country, year] = new URL(
    url,
    "https://holidays.test",
  ).pathname.split("/");
  const context = new RouterContextProvider();
  context.set(holidaysDataContext, data);
  try {
    return await countryYearLoader({
      request: new Request(new URL(url, "https://holidays.test")),
      params: { country, year },
      context,
    } as unknown as Parameters<typeof countryYearLoader>[0]);
  } catch (thrown) {
    return thrown;
  }
}

describe("a Country's year", () => {
  it("lists its Holidays in date order, each with its date", async () => {
    renderAt("/countries/gb/2026", data);

    expect(
      await screen.findByRole("heading", { level: 2, name: "United Kingdom" }),
    ).toBeInTheDocument();
    expect(rows()).toEqual([
      expect.stringMatching(/^1 Jan.*New Year's Day/),
      expect.stringMatching(/^4 May.*Early May Bank Holiday/),
      expect.stringMatching(/^25 Dec.*Christmas Day/),
    ]);
  });

  it("marks an Added Holiday and a Corrected one, each saying so", async () => {
    renderAt("/countries/gb/2026", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    const list = within(holidaysColumn()).getByRole("list", {
      name: "Holidays",
    });
    const row = (name: string) =>
      within(list).getByRole("link", { name: new RegExp(name) });
    expect(row("Christmas Day")).toHaveAccessibleName(/Added by hand/);
    expect(
      within(row("Christmas Day")).getByTitle("Added by hand"),
    ).toBeInTheDocument();
    expect(row("Early May")).toHaveAccessibleName(/Corrected/);
    expect(row("Early May")).not.toHaveAccessibleName(/Added by hand/);
  });

  it("links each Holiday to its page, keeping the Countries' search", async () => {
    renderAt("/countries/gb/2026?q=uni&page=1&size=5", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    const link = within(holidaysColumn()).getByRole("link", {
      name: /Christmas Day/,
    });
    expect(link.getAttribute("href")).toMatch(
      /^\/countries\/gb\/2026\/holidays\/[0-9A-Z]{26}\?q=uni&size=5$/,
    );
  });

  it("says a year with no Holidays hasn't been Synced", async () => {
    renderAt("/countries/gb/2027", data);

    expect(
      await within(
        await screen.findByRole("region", { name: "United Kingdom" }),
      ).findByText("2027 hasn't been Synced."),
    ).toBeInTheDocument();
    expect(
      within(holidaysColumn()).queryByRole("list", { name: "Holidays" }),
    ).not.toBeInTheDocument();
  });

  it("offers every year the Country has Holidays in, and the current and next years", async () => {
    renderAt("/countries/gb/2026", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    const year = within(holidaysColumn()).getByRole("combobox", {
      name: "Year",
    });
    expect(year).toHaveTextContent("2026");
    fireEvent.keyDown(year, { key: "Enter" });

    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "2024",
      "2026",
      "2027",
    ]);
  });

  it("offers the year shown, even with no Holidays", async () => {
    renderAt("/countries/gb/2031", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    fireEvent.keyDown(
      within(holidaysColumn()).getByRole("combobox", { name: "Year" }),
      { key: "Enter" },
    );

    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "2024",
      "2026",
      "2027",
      "2031",
    ]);
  });

  it("moves to the year picked, keeping the Countries' search", async () => {
    renderAt("/countries/gb/2026?q=uni", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    fireEvent.keyDown(
      within(holidaysColumn()).getByRole("combobox", { name: "Year" }),
      { key: "Enter" },
    );
    fireEvent.click(await screen.findByRole("option", { name: "2024" }));

    await waitFor(() => expect(location()).toBe("/countries/gb/2024?q=uni"));
    await waitFor(() =>
      expect(rows()).toEqual([expect.stringMatching(/Boxing Day/)]),
    );
  });

  it("shows only that Country's Holidays", async () => {
    renderAt("/countries/de/2026", data);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Germany" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Tag der Deutschen Einheit")).toBeInTheDocument();
    expect(screen.queryByText("Christmas Day")).not.toBeInTheDocument();
  });
});

describe("a Country's year's URL", () => {
  it("redirects an uppercase Country to its lowercase code, keeping the rest", async () => {
    const response = (await load("/countries/GB/2026?q=gb")) as Response;

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/countries/gb/2026?q=gb");
  });

  it("redirects a Holiday's uppercase Country too", async () => {
    const response = (await load(
      "/countries/GB/2026/holidays/01KC0000000000000000000000/changes",
    )) as Response;

    expect(response.headers.get("Location")).toBe(
      "/countries/gb/2026/holidays/01KC0000000000000000000000/changes",
    );
  });

  it.each([["26"], ["twenty"], ["02026"]])(
    "is not found for a year that isn't four digits, %s",
    async (year) => {
      expect(await load(`/countries/gb/${year}`)).toMatchObject({
        init: { status: 404 },
      });
    },
  );

  it("shows an unknown Country's not-found under the Countries", async () => {
    renderAt("/countries/xx/2026?q=a", data);

    expect(
      await screen.findByRole("heading", { name: "Country not found" }),
    ).toBeInTheDocument();
    expect(countriesColumn()).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All countries" })).toHaveAttribute(
      "href",
      "/?q=a",
    );
  });
});

describe("a Country's year's columns", () => {
  it("shows the Countries beside it from md, and its ← to them below", async () => {
    renderAt("/countries/gb/2026?q=uni", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    expect(shownAt(countriesColumn())).toEqual({
      sm: false,
      md: true,
      lg: true,
    });
    expect(shownAt(holidaysColumn())).toEqual({ sm: true, md: true, lg: true });
    const back = within(holidaysColumn()).getByRole("link", {
      name: "All countries",
    });
    expect(back).toHaveAttribute("href", "/?q=uni");
    expect(shownAt(back)).toEqual({ sm: true, md: false, lg: false });
  });

  it("shows only the Countries below md at /, with Pick a Country beside them from md", async () => {
    renderAt("/", data);

    const pick = await screen.findByText("Pick a Country");
    expect(shownAt(countriesColumn())).toEqual({
      sm: true,
      md: true,
      lg: true,
    });
    expect(shownAt(pick.closest("[data-column]") as HTMLElement)).toEqual({
      sm: false,
      md: true,
      lg: true,
    });
  });
});
