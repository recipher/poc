import { testDb } from "@poc/db/testing";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import { loadAsNavigation } from "../test/loader";
import { renderAt, shownAt } from "../test/render";
import { loader as holidayLoader } from "./holiday";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createHolidaysData(db, user);

const christmas = await data.addHoliday("GB", 2026, {
  name: "Christmas Day",
  date: "2026-12-25",
  observed: "2026-12-28",
});

// Synced from HolidayAPI, then Corrected: its uuid is never shown.
const earlyMay = "01KC0000000000000000000000";
await owner
  .insertInto("holidays")
  .values({
    id: earlyMay,
    country: "GB",
    year: 2026,
    name: "Early May Bank Holiday",
    date: "2026-05-04",
    uuid: "4a3b5e2c-0000-4000-8000-000000000001",
    syncedName: "May Day",
    syncedDate: "2026-05-05",
    syncedRegions: [],
    syncedListed: true,
    corrected: true,
    createdBy: { id: "system", name: "System", email: "" },
    updatedBy: user,
  })
  .execute();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

const holidayColumn = (name = "Christmas Day") =>
  screen.getByRole("article", { name });
const holidaysColumn = () =>
  screen.getByRole("region", { name: "United Kingdom" });
const countriesColumn = () => screen.getByRole("region", { name: "Holidays" });

/** A Change's fields, as label and value text. */
const fields = (change: HTMLElement) =>
  [...change.querySelectorAll("dt")].map((label) => [
    label.textContent,
    label.nextElementSibling!.textContent,
  ]);

/** Runs the Holiday route's loader for `url`, as a navigation would. */
function load(url: string) {
  const [, , country, year, , id] = new URL(
    url,
    "https://holidays.test",
  ).pathname.split("/");
  return loadAsNavigation(holidayLoader, url, { country, year, id }, data);
}

describe("a Holiday's page", () => {
  it("shows its Details, beside the year's Holidays and the Countries", async () => {
    renderAt(`/countries/gb/2026/holidays/${christmas.id}`, data);

    const holiday = within(
      await screen.findByRole("article", { name: "Christmas Day" }),
    );
    expect(holiday.getByRole("link", { name: "Details" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const details = holiday.getByText("Date").closest("dl");
    expect(details).toHaveTextContent(
      "Date25 Dec 2026Observed date28 Dec 2026RegionsNationwide",
    );
    expect(
      within(holiday.getByRole("list", { name: "Badges" }))
        .getAllByRole("listitem")
        .map((badge) => badge.textContent),
    ).toEqual(["Added by hand"]);
    expect(holidaysColumn()).toBeInTheDocument();
    expect(countriesColumn()).toBeInTheDocument();
  });

  it("shows a Corrected Holiday's own values, with HolidayAPI's beneath, never its uuid", async () => {
    renderAt(`/countries/gb/2026/holidays/${earlyMay}`, data);

    const holiday = within(
      await screen.findByRole("article", { name: "Early May Bank Holiday" }),
    );
    expect(
      within(holiday.getByRole("list", { name: "Badges" }))
        .getAllByRole("listitem")
        .map((badge) => badge.textContent),
    ).toEqual(["Corrected"]);
    expect(holiday.getByText("4 May 2026")).toBeInTheDocument();
    expect(holiday.getByText("HolidayAPI: 5 May 2026")).toBeInTheDocument();
    expect(holiday.getByText("HolidayAPI: May Day")).toBeInTheDocument();
    expect(screen.queryByText(/4a3b5e2c/)).not.toBeInTheDocument();
  });

  it("has a Changes tab where adding it is the first Change, listing every field", async () => {
    renderAt(`/countries/gb/2026/holidays/${christmas.id}/changes?q=uni`, data);

    const holiday = within(
      await screen.findByRole("article", { name: "Christmas Day" }),
    );
    expect(holiday.getByRole("link", { name: "Changes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(holiday.getByRole("link", { name: "Details" })).toHaveAttribute(
      "href",
      `/countries/gb/2026/holidays/${christmas.id}?q=uni`,
    );
    const list = await holiday.findByRole("list", { name: "Changes" });
    const changes = within(list)
      .getAllByRole("listitem")
      .filter((item) => item.parentElement === list);
    expect(changes).toHaveLength(1);
    expect(changes[0]!.querySelector("header")).toHaveTextContent("AddedAlice");
    expect(fields(changes[0]!)).toEqual([
      ["Name", "Christmas Day"],
      ["Date", "25 Dec 2026"],
      ["Observed date", "28 Dec 2026"],
      ["Regions", "Nationwide"],
      ["Removed", "No"],
      ["Dropped", "No"],
      ["Corrected", "No"],
    ]);
  });
});

describe("a Holiday's URL", () => {
  it.each([
    ["Country", `/countries/de/2026/holidays/${christmas.id}?q=uni`],
    ["year", `/countries/gb/2027/holidays/${christmas.id}?q=uni`],
  ])(
    "redirects a Holiday under the wrong %s to its own, keeping the search",
    async (_, url) => {
      const response = (await load(url)) as Response;

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/countries/gb/2026/holidays/${christmas.id}?q=uni`,
      );
    },
  );

  it("keeps the tab when it redirects", async () => {
    const response = (await load(
      `/countries/fr/2026/holidays/${christmas.id}/changes`,
    )) as Response;

    expect(response.headers.get("Location")).toBe(
      `/countries/gb/2026/holidays/${christmas.id}/changes`,
    );
  });

  it("shows an unknown Holiday's not-found beside the year's Holidays", async () => {
    renderAt(
      "/countries/gb/2026/holidays/01KC9999999999999999999999?q=uni",
      data,
    );

    expect(
      await screen.findByRole("heading", { name: "Holiday not found" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The link may be wrong, or you may not have access."),
    ).toBeInTheDocument();
    expect(holidaysColumn()).toBeInTheDocument();
    expect(countriesColumn()).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "United Kingdom 2026" }),
    ).toHaveAttribute("href", "/countries/gb/2026?q=uni");
  });
});

describe("a Holiday's columns", () => {
  it("shows the Holidays beside it from md and the Countries from lg, the Holidays' ← while the Countries are hidden", async () => {
    renderAt(`/countries/gb/2026/holidays/${christmas.id}?q=uni`, data);
    await screen.findByRole("article", { name: "Christmas Day" });

    expect(shownAt(countriesColumn())).toEqual({
      sm: false,
      md: false,
      lg: true,
    });
    expect(shownAt(holidaysColumn())).toEqual({
      sm: false,
      md: true,
      lg: true,
    });
    expect(shownAt(holidayColumn().parentElement!)).toEqual({
      sm: true,
      md: true,
      lg: true,
    });

    const toCountries = within(holidaysColumn()).getByRole("link", {
      name: "All countries",
    });
    expect(toCountries).toHaveAttribute("href", "/?q=uni");
    expect(shownAt(toCountries)).toEqual({ sm: true, md: true, lg: false });
  });

  it("has one ← to the year, in its heading row before the name, at every width", async () => {
    renderAt(
      `/countries/gb/2026/holidays/${christmas.id}?q=uni&region=gb-sct&removed=1`,
      data,
    );
    await screen.findByRole("article", { name: "Christmas Day" });

    const [toYear, ...others] = within(holidayColumn()).getAllByRole("link", {
      name: "United Kingdom 2026",
    });
    expect(others).toHaveLength(0);
    expect(toYear).toHaveAttribute(
      "href",
      "/countries/gb/2026?q=uni&region=gb-sct&removed=1",
    );
    expect(shownAt(toYear!)).toEqual({ sm: true, md: true, lg: true });

    const name = within(holidayColumn()).getByRole("heading", {
      name: "Christmas Day",
    });
    expect(toYear!.nextElementSibling).toContainElement(name);
  });

  it("highlights the open Holiday in the list", async () => {
    renderAt(`/countries/gb/2026/holidays/${christmas.id}`, data);
    await screen.findByRole("article", { name: "Christmas Day" });

    await waitFor(() =>
      expect(
        within(holidaysColumn()).getByRole("link", { name: /Christmas Day/ }),
      ).toHaveAttribute("aria-current", "page"),
    );
  });
});
