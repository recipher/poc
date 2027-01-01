import { testDb } from "@poc/db/testing";
import { fireEvent, screen, within } from "@testing-library/react";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import { location, openFilters, renderAt } from "../test/render";

// The tests add Regions and Holidays, so they get their own database. Only
// the owner may add Regions, as Sync does.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createHolidaysData(db, user);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-01T12:00:00Z"));
  await sql`truncate holidays, history, regions`.execute(owner);
  // Two of the United Kingdom's Regions, as Sync takes them.
  await owner
    .insertInto("regions")
    .values([
      { code: "GB-SCT", country: "GB", name: "Scotland" },
      { code: "GB-WLS", country: "GB", name: "Wales" },
    ])
    .execute();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Adds a Holiday to the United Kingdom's 2026, as an Administrator would. */
function added(name: string, date: string, regions: string[] = []) {
  return data.addHoliday("GB", 2026, { name, date, observed: null, regions });
}

/**
 * Adds to the United Kingdom's 2026 a Holiday in use, a Removed one, a
 * Dropped one, and a day with one in use and one Removed.
 */
async function addRemovedAndDropped() {
  await added("New Year's Day", "2026-01-01");
  const removed = await added("Christmas Day", "2026-12-25");
  await data.removeHoliday(removed.id);
  const dropped = await added("Boxing Day", "2026-12-26");
  await owner
    .updateTable("holidays")
    .set({ dropped: true })
    .where("id", "=", dropped.id)
    .execute();
  const hogmanay = await added("Hogmanay", "2026-12-31");
  await data.removeHoliday(hogmanay.id);
  await added("Old Year's Night", "2026-12-31");
}

/** Renders `url` and waits for its Holidays column. */
async function shown(url: string) {
  renderAt(url, data);
  await screen.findByRole("heading", { level: 2, name: "United Kingdom" });
}

const calendar = () => screen.getByRole("region", { name: "Calendar" });
/** The days the calendar marks, muted or not as `muted`, as ISO dates. */
const marked = ({ muted = false } = {}) =>
  [
    ...calendar().querySelectorAll(
      muted ? "[data-marked][data-muted]" : "[data-marked]:not([data-muted])",
    ),
  ].map((day) => day.getAttribute("data-day"));
/** The calendar's months, by their labels. */
const months = () =>
  within(calendar())
    .getAllByRole("grid")
    .map((month) => month.getAttribute("aria-label"));

describe("a Country's year's calendar", () => {
  it("shows the year's 12 months beside the Holidays", async () => {
    await added("Christmas Day", "2026-12-25");
    await shown("/countries/gb/2026");

    expect(months()).toEqual([
      "January 2026",
      "February 2026",
      "March 2026",
      "April 2026",
      "May 2026",
      "June 2026",
      "July 2026",
      "August 2026",
      "September 2026",
      "October 2026",
      "November 2026",
      "December 2026",
    ]);
  });

  it("starts its weeks on Monday", async () => {
    await shown("/countries/gb/2026");

    // Each week's first day, the days before January's first hidden.
    const january = within(calendar()).getAllByRole("grid")[0];
    expect(
      within(january)
        .getAllByRole("row")
        .map((week) =>
          within(week).getAllByRole("gridcell")[0].getAttribute("data-day"),
        ),
    ).toEqual([
      "2025-12-29",
      "2026-01-05",
      "2026-01-12",
      "2026-01-19",
      "2026-01-26",
    ]);
  });

  it.each([
    ["the year shown", "2026", ["2026-06-01"]],
    ["another year", "2027", []],
  ] as const)("marks today in %s only", async (_, year, today) => {
    await shown(`/countries/gb/${year}`);

    expect(
      [...calendar().querySelectorAll("[data-today]")].map((day) =>
        day.getAttribute("data-day"),
      ),
    ).toEqual(today);
  });

  it("shows the year's 12 months for a year with no Holidays", async () => {
    await shown("/countries/gb/2031");

    expect(months()).toHaveLength(12);
    expect(months()[0]).toBe("January 2031");
    expect(months()[11]).toBe("December 2031");
    expect(marked()).toEqual([]);
  });

  it("marks the days of every Region's Holidays", async () => {
    await added("New Year's Day", "2026-01-01");
    await added("St David's Day", "2026-03-01", ["GB-WLS"]);
    await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    await shown("/countries/gb/2026");

    expect(marked()).toEqual(["2026-01-01", "2026-03-01", "2026-11-30"]);
  });

  it("marks only the nationwide Holidays' days and a Region's own in its view", async () => {
    await added("New Year's Day", "2026-01-01");
    await added("St David's Day", "2026-03-01", ["GB-WLS"]);
    await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    await shown("/countries/gb/2026?region=gb-sct");

    expect(marked()).toEqual(["2026-01-01", "2026-11-30"]);
  });

  it("marks as regional the days whose Holidays are all only of some Regions", async () => {
    await added("New Year's Day", "2026-01-01");
    await added("St David's Day", "2026-03-01", ["GB-WLS"]);
    await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    await added("Christmas Day", "2026-12-25");
    await added("Christmas in Scotland", "2026-12-25", ["GB-SCT"]);
    await shown("/countries/gb/2026");

    const regional = [...calendar().querySelectorAll("[data-regional]")].map(
      (day) => day.getAttribute("data-day"),
    );
    expect(regional).toEqual(["2026-03-01", "2026-11-30"]);
  });

  it("doesn't mark Removed and Dropped Holidays' days", async () => {
    await addRemovedAndDropped();
    await shown("/countries/gb/2026");

    expect(marked()).toEqual(["2026-01-01", "2026-12-31"]);
    expect(marked({ muted: true })).toEqual([]);
  });

  it("marks them muted with Show removed, when they're all the day has", async () => {
    await addRemovedAndDropped();
    await shown("/countries/gb/2026?removed=1");

    expect(marked()).toEqual(["2026-01-01", "2026-12-31"]);
    expect(marked({ muted: true })).toEqual(["2026-12-25", "2026-12-26"]);
  });

  it("draws a day by the Holiday that still counts, striking the Removed one through in its list", async () => {
    await addRemovedAndDropped();
    await shown("/countries/gb/2026?removed=1");
    const mixed = within(calendar()).getByRole("button", { name: /Hogmanay/ });
    const struck = (root: HTMLElement) =>
      [...root.querySelectorAll("s")].map((each) => each.textContent);

    expect(marked()).toContain("2026-12-31");
    fireEvent.pointerMove(mixed);
    const tooltip = await screen.findByRole("tooltip");
    expect(struck(tooltip)).toEqual(["Hogmanay"]);

    fireEvent.click(mixed);
    const list = await screen.findByRole("dialog");
    expect(struck(list)).toEqual(["Hogmanay"]);
    expect(list).toHaveTextContent("Hogmanay (Removed)");
    expect(list).toHaveTextContent("Old Year's Night");
  });

  it("leaves a day whose only Holidays are Removed or Dropped with nothing to open, until Show removed", async () => {
    await addRemovedAndDropped();
    await shown("/countries/gb/2026");

    for (const date of ["2026-12-25", "2026-12-26"]) {
      expect(within(day(date)).queryByRole("link")).not.toBeInTheDocument();
    }
  });

  it("doesn't mark a Holiday's Observed date", async () => {
    await data.addHoliday("GB", 2026, {
      name: "Christmas Day",
      date: "2026-12-25",
      observed: "2026-12-28",
    });
    await shown("/countries/gb/2026");

    expect(marked()).toEqual(["2026-12-25"]);
  });

  it("links a day with one Holiday to it, keeping the search", async () => {
    const christmas = await added("Christmas Day", "2026-12-25");
    const path = `/countries/gb/2026/holidays/${christmas.id}?q=uni&region=gb-sct&removed=1`;
    await shown("/countries/gb/2026?q=uni&region=gb-sct&removed=1");

    const day = within(calendar()).getByRole("link", {
      name: "Friday 25 December 2026: Christmas Day",
    });
    expect(day).toHaveAttribute("href", path);
    fireEvent.click(day);

    await screen.findByRole("article", { name: "Christmas Day" });
    expect(location()).toBe(path);
  });

  it("marks a day with several Holidays", async () => {
    await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    await added("Remembrance Monday", "2026-11-30", ["GB-WLS"]);
    await shown("/countries/gb/2026");

    expect(marked()).toEqual(["2026-11-30"]);
  });

  it("names each day and what its Holidays are", async () => {
    await addRemovedAndDropped();
    await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    await added("Staff party", "2026-06-01");
    await shown("/countries/gb/2026?removed=1");

    const names = [
      ...within(calendar()).getAllByRole("link"),
      ...within(calendar()).getAllByRole("button"),
    ].map((each) => each.getAttribute("aria-label"));
    expect(names).toEqual([
      "Thursday 1 January 2026: New Year's Day",
      "Monday 1 June 2026, today: Staff party",
      "Monday 30 November 2026: St Andrew's Day (some Regions)",
      "Friday 25 December 2026: Christmas Day (Removed)",
      "Saturday 26 December 2026: Boxing Day (Dropped)",
      "Thursday 31 December 2026: Hogmanay (Removed), Old Year's Night",
    ]);
  });

  it("explains its marks in words", async () => {
    await shown("/countries/gb/2026?removed=1");

    const key = within(calendar()).getByRole("list", { name: "Key" });
    expect(
      within(key)
        .getAllByRole("listitem")
        .map((line) => line.textContent),
    ).toEqual([
      "Holiday in the whole Country",
      "Holiday in some Regions",
      "1Removed or Dropped",
      "Non-working day",
      "1Today",
    ]);
  });

  it("leaves Removed and Dropped out of its key unless they show", async () => {
    await shown("/countries/gb/2026");

    expect(
      within(calendar()).queryByText("Removed or Dropped"),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["gb", "Monday to Friday, set for none", ["03", "04"]],
    ["bh", "its own", ["02", "03"]],
  ])(
    "marks the days outside the Working week of %s, %s",
    async (country, _, days) => {
      renderAt(`/countries/${country}/2026`, data);
      const year = await screen.findByRole("region", { name: "Calendar" });

      const january = within(year).getAllByRole("grid")[0];
      const named = within(january)
        .getAllByRole("gridcell", { name: /, non-working day$/ })
        .slice(0, 2);
      expect(named.map((each) => each.getAttribute("data-day"))).toEqual(
        days.map((each) => `2026-01-${each}`),
      );
    },
  );

  it("names a day's Holidays when it's hovered", async () => {
    await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    await added("Remembrance Monday", "2026-11-30", ["GB-WLS"]);
    await shown("/countries/gb/2026");

    fireEvent.pointerMove(
      within(calendar()).getByRole("button", {
        name: /Remembrance Monday.*St Andrew's Day/,
      }),
    );

    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Monday 30 November 2026");
    expect(tooltip).toHaveTextContent("St Andrew's Day");
    expect(tooltip).toHaveTextContent("Remembrance Monday");
  });

  it("names a one-Holiday day's Holiday when it's hovered", async () => {
    await added("Christmas Day", "2026-12-25");
    await shown("/countries/gb/2026");

    fireEvent.pointerMove(
      within(calendar()).getByRole("link", {
        name: "Friday 25 December 2026: Christmas Day",
      }),
    );

    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Christmas Day",
    );
  });

  it("lists a day's several Holidays as links when it's clicked, keeping the search", async () => {
    const andrew = await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    const remembrance = await added("Remembrance Monday", "2026-11-30", [
      "GB-WLS",
    ]);
    const search = "?q=uni&removed=1";
    await shown(`/countries/gb/2026${search}`);

    fireEvent.click(
      within(calendar()).getByRole("button", {
        name: /Remembrance Monday.*St Andrew's Day/,
      }),
    );

    const popover = await screen.findByRole("dialog");
    const links = within(popover).getAllByRole("link");
    expect(
      links.map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      [
        "Remembrance Monday (some Regions)",
        `/countries/gb/2026/holidays/${remembrance.id}${search}`,
      ],
      [
        "St Andrew's Day (some Regions)",
        `/countries/gb/2026/holidays/${andrew.id}${search}`,
      ],
    ]);

    fireEvent.click(links[0]);
    await screen.findByRole("article", { name: "Remembrance Monday" });
    expect(location()).toBe(
      `/countries/gb/2026/holidays/${remembrance.id}${search}`,
    );
  });

  it.each([
    ["a Holiday", "", "article", "Christmas Day"],
    ["a Holiday's Changes", "/changes", "article", "Christmas Day"],
    ["Edit", "/edit", "region", "Edit Christmas Day"],
  ] as const)(
    "is gone with %s open, and back once it's closed",
    async (_, tab, role, name) => {
      const christmas = await added("Christmas Day", "2026-12-25");
      await shown(`/countries/gb/2026/holidays/${christmas.id}${tab}`);
      await screen.findByRole(role, { name });

      expect(
        screen.queryByRole("region", { name: "Calendar" }),
      ).not.toBeInTheDocument();

      // Show removed closes it.
      fireEvent.click(
        (await openFilters()).getByRole("switch", { name: "Show removed" }),
      );
      expect(
        await screen.findByRole("region", { name: "Calendar" }),
      ).toBeInTheDocument();
    },
  );

  it("is gone with Add open", async () => {
    await shown("/countries/gb/2026/holidays/new");
    await screen.findByRole("region", { name: "New Holiday" });

    expect(
      screen.queryByRole("region", { name: "Calendar" }),
    ).not.toBeInTheDocument();
  });
});

/** The calendar's day for an ISO date. */
const day = (date: string) => {
  const found = calendar().querySelector<HTMLElement>(`[data-day="${date}"]`);
  if (!found) throw new Error(`No day ${date} on the calendar`);
  return found;
};
/** The calendar's highlighted days, as ISO dates. */
const highlightedDays = () =>
  [...calendar().querySelectorAll("[data-highlighted]")].map((highlighted) =>
    highlighted.getAttribute("data-day"),
  );
const list = () => screen.getByRole("region", { name: "Holidays" });
/** The list's row for the Holiday named `name`. */
const row = (name: string) => {
  const found = [...list().querySelectorAll<HTMLElement>("[data-row]")].find(
    (each) => each.textContent.includes(name),
  );
  if (!found) throw new Error(`No row for ${name}`);
  return found;
};
/** The list's highlighted rows, by their Holidays' names. */
const highlightedRows = () =>
  [...list().querySelectorAll("[data-row][data-highlighted]")].map(
    (each) => each.querySelector(".font-medium")?.textContent,
  );

describe("a Country's year's highlight", () => {
  it("highlights a row's day while it's hovered", async () => {
    await added("New Year's Day", "2026-01-01");
    await added("Christmas Day", "2026-12-25");
    await shown("/countries/gb/2026");

    fireEvent.pointerEnter(row("Christmas Day"));
    expect(highlightedDays()).toEqual(["2026-12-25"]);

    fireEvent.pointerLeave(row("Christmas Day"));
    expect(highlightedDays()).toEqual([]);
  });

  it("highlights a row's day while it's focused", async () => {
    await added("New Year's Day", "2026-01-01");
    await added("Christmas Day", "2026-12-25");
    await shown("/countries/gb/2026");

    fireEvent.focus(row("Christmas Day"));
    expect(highlightedDays()).toEqual(["2026-12-25"]);

    fireEvent.blur(row("Christmas Day"));
    expect(highlightedDays()).toEqual([]);
  });

  it.each([
    ["hovered", fireEvent.pointerEnter, fireEvent.pointerLeave],
    ["focused", fireEvent.focus, fireEvent.blur],
  ] as const)(
    "highlights every row of a day while it's %s",
    async (_, enter, leave) => {
      await added("New Year's Day", "2026-01-01");
      await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
      await added("Remembrance Monday", "2026-11-30", ["GB-WLS"]);
      await shown("/countries/gb/2026");

      // The day's contents, whatever they are, or the day itself.
      const target =
        day("2026-11-30").querySelector<HTMLElement>("a, button") ??
        day("2026-11-30");
      enter(target);
      expect(highlightedRows()).toEqual([
        "Remembrance Monday",
        "St Andrew's Day",
      ]);
      expect(highlightedDays()).toEqual(["2026-11-30"]);

      leave(target);
      expect(highlightedRows()).toEqual([]);
      expect(highlightedDays()).toEqual([]);
    },
  );

  it("keeps a day highlighted while the pointer is in its popover, until it leaves", async () => {
    await added("St Andrew's Day", "2026-11-30", ["GB-SCT"]);
    await added("Remembrance Monday", "2026-11-30", ["GB-WLS"]);
    await shown("/countries/gb/2026");
    const trigger = within(calendar()).getByRole("button", {
      name: /Remembrance Monday.*St Andrew's Day/,
    });
    fireEvent.pointerEnter(trigger);
    fireEvent.click(trigger);
    const link = within(await screen.findByRole("dialog")).getAllByRole(
      "link",
    )[0];

    // The popover is portalled out of the day, but React's tree keeps it in.
    fireEvent.pointerOut(trigger, { relatedTarget: link });
    fireEvent.pointerOver(link, { relatedTarget: trigger });
    expect(highlightedDays()).toEqual(["2026-11-30"]);

    fireEvent.pointerOut(link, { relatedTarget: list() });
    fireEvent.pointerOver(list(), { relatedTarget: link });
    expect(highlightedDays()).toEqual([]);
  });

  it("highlights a Holiday's date, never its Observed date", async () => {
    await data.addHoliday("GB", 2026, {
      name: "Boxing Day",
      date: "2026-12-26",
      observed: "2026-12-28",
    });
    await shown("/countries/gb/2026");

    fireEvent.pointerEnter(row("Boxing Day"));
    expect(highlightedDays()).toEqual(["2026-12-26"]);

    fireEvent.pointerLeave(row("Boxing Day"));
    fireEvent.pointerEnter(day("2026-12-28"));
    expect(highlightedRows()).toEqual([]);
  });
});
