import { testDb } from "@poc/db/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import { loadAsNavigation } from "../test/loader";
import { location, renderAt } from "../test/render";
import { loader as countryYearLoader } from "./country-year";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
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

const holidaysColumn = () => screen.getByRole("region", { name: "Holidays" });
const countriesColumn = () => screen.getByRole("region", { name: "Countries" });
/** The Holidays column's rows. */
const rows = () =>
  within(within(holidaysColumn()).getByRole("list"))
    .getAllByRole("listitem")
    .map((row) => row.textContent);

/** Runs the Country-and-year route's loader for `url`, as a navigation would. */
function load(url: string) {
  const [, , country, year] = new URL(
    url,
    "https://holidays.test",
  ).pathname.split("/");
  return loadAsNavigation(countryYearLoader, url, { country, year }, data);
}

describe("a Country's year", () => {
  it("lists its Holidays in date order, each with its date", async () => {
    renderAt("/countries/gb/2026", data);

    expect(
      await screen.findByRole("heading", { level: 2, name: "United Kingdom" }),
    ).toBeInTheDocument();
    expect(rows()).toEqual([
      expect.stringMatching(/^New Year's Day1 Jan/),
      expect.stringMatching(/^Early May Bank Holiday4 May/),
      expect.stringMatching(/^Christmas Day25 Dec/),
    ]);
  });

  it("marks an Added Holiday and a Corrected one, each saying so", async () => {
    renderAt("/countries/gb/2026", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    const list = within(holidaysColumn()).getByRole("list");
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
        await screen.findByRole("region", { name: "Holidays" }),
      ).findByText("2027 hasn’t been Synced."),
    ).toBeInTheDocument();
    expect(
      within(holidaysColumn()).getByText("No Holidays yet"),
    ).toBeInTheDocument();
    expect(
      within(holidaysColumn()).getByRole("link", { name: "Add a Holiday" }),
    ).toHaveAttribute("href", "/countries/gb/2027/holidays/new");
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

  it("moves to the year chosen, keeping the Countries' search", async () => {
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
    expect(
      screen.getByText(/Choose another from the list\.$/),
    ).toBeInTheDocument();
    expect(countriesColumn()).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Countries" }),
    ).toHaveAttribute("href", "/?q=a");
  });
});

describe("a Country's year beside the Countries", () => {
  it("goes back to them as they were, and on to the Countries either side", async () => {
    renderAt("/countries/gb/2026?q=uni&size=5", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    expect(countriesColumn()).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Countries" }),
    ).toHaveAttribute("href", "/?q=uni&size=5");
    expect(screen.getByRole("link", { name: "Next Country" })).toHaveAttribute(
      "href",
      "/countries/us/2026?q=uni&size=5",
    );
  });
});

describe("the List and Calendar views", () => {
  const view = (name: string) =>
    within(screen.getByRole("group", { name: "View" })).getByRole("link", {
      name,
    });

  it.each([
    ["no view", "", "List"],
    ["the calendar", "&view=calendar", "Calendar"],
    ["a view there isn't", "&view=agenda", "List"],
  ])("shows, for %s, its own", async (_, param, current) => {
    renderAt(`/countries/gb/2026?q=uni${param}`, data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    expect(view(current)).toHaveAttribute("aria-current");
    expect(view("List")).toHaveAttribute("href", "/countries/gb/2026?q=uni");
    expect(view("Calendar")).toHaveAttribute(
      "href",
      "/countries/gb/2026?q=uni&view=calendar",
    );
  });

  it("keeps the view on every link", async () => {
    renderAt("/countries/gb/2026?q=uni&view=calendar", data);
    await screen.findByRole("heading", { level: 2, name: "United Kingdom" });

    const kept = [
      ...within(countriesColumn()).getAllByRole("link"),
      ...within(holidaysColumn())
        .getAllByRole("link")
        .filter((link) => link !== view("List")),
      ...within(screen.getByRole("region", { name: "Calendar" })).getAllByRole(
        "link",
      ),
      within(screen.getByRole("banner")).getByRole("link", { name: "Sync" }),
    ].map((link) => link.getAttribute("href"));
    expect(kept.length).toBeGreaterThan(9);
    for (const href of kept) expect(href).toMatch(/[?&]view=calendar/);
  });

  it("switches beside a form without closing it or losing what's typed", async () => {
    renderAt("/countries/gb/2026/holidays/new?q=uni", data);
    const form = within(
      await screen.findByRole("region", { name: "New Holiday" }),
    );
    fireEvent.change(form.getByLabelText("Name"), {
      target: { value: "Half-typed" },
    });

    fireEvent.click(view("Calendar"));

    await waitFor(() =>
      expect(location()).toBe(
        "/countries/gb/2026/holidays/new?q=uni&view=calendar",
      ),
    );
    expect(form.getByLabelText("Name")).toBeInTheDocument();
    expect(form.getByLabelText("Name")).toHaveValue("Half-typed");
  });

  it("leads from an open Holiday back to the year's calendar", async () => {
    renderAt("/countries/gb/2026?q=uni", data);
    await screen.findByRole("region", { name: "Calendar" });
    const back = { name: "Show calendar" };
    expect(screen.queryByRole("link", back)).not.toBeInTheDocument();

    fireEvent.click(
      within(holidaysColumn()).getByRole("link", { name: /Christmas Day/ }),
    );
    await screen.findByRole("article", { name: "Christmas Day" });
    const toCalendar = screen.getByRole("link", back);
    expect(toCalendar).toHaveAttribute("href", "/countries/gb/2026?q=uni");
    fireEvent.click(toCalendar);

    await waitFor(() =>
      expect(screen.queryByRole("article")).not.toBeInTheDocument(),
    );
    expect(
      screen.getByRole("region", { name: "Calendar" }),
    ).toBeInTheDocument();
  });

  it("goes back to the view a Holiday was opened from", async () => {
    renderAt("/countries/gb/2026?view=calendar", data);
    fireEvent.click(
      within(await screen.findByRole("region", { name: "Calendar" })).getByRole(
        "link",
        { name: /Christmas Day/ },
      ),
    );
    await screen.findByRole("article", { name: "Christmas Day" });

    expect(
      screen.getByRole("link", { name: "Back to Holidays" }),
    ).toHaveAttribute("href", "/countries/gb/2026?view=calendar");
    expect(
      screen
        .getByRole("link", { name: "Previous Holiday" })
        .getAttribute("href"),
    ).toMatch(/\?view=calendar$/);
  });
});
