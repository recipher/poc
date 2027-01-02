import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";
import { networkFailure, serverError } from "@poc/ui/react-router.testing";
import { queryToast, findToast } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createHolidaysData } from "../data/holidays.server";
import { location, renderAt } from "../test/render";
import { listedWeek } from "../test/working-weeks";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createHolidaysData(db, {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
});

/** Leaves only the seeded Working weeks. */
afterEach(async () => {
  await owner
    .deleteFrom("history")
    .where("recordKind", "=", "working-week")
    .where(
      "recordId",
      "in",
      owner
        .selectFrom("workingWeeks")
        .select("id")
        .where("country", "in", ["GB", "FR"]),
    )
    .execute();
  await owner
    .deleteFrom("workingWeeks")
    .where("country", "in", ["GB", "FR"])
    .execute();
});

/** Lists `country` as working `days`, as an Administrator had set it. */
async function list(country: "GB" | "FR", days: IsoWeekday[]) {
  await owner
    .insertInto("workingWeeks")
    .values({
      id: newId(),
      country,
      days,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
}

/** The Working weeks grid, once it shows. */
const grid = () => screen.findByRole("table", { name: "Working weeks" });

/** The grid's body rows: one per Country. */
async function countryRows() {
  return within(await grid())
    .getAllByRole("row")
    .filter((row) => within(row).queryByRole("rowheader"));
}

/** The days a row shows as working, pressed, by their column's name. */
function workingDaysOf(row: HTMLElement) {
  const columns = within(row.closest("table")!)
    .getAllByRole("columnheader")
    .slice(1)
    .map((header) => header.textContent);
  return within(row)
    .getAllByRole("cell")
    .flatMap((cell, at) =>
      within(cell).queryByRole("button", { pressed: true })
        ? [columns[at]]
        : [],
    );
}

/** The row of the Country named `name`, once the grid shows. */
async function rowOf(name: string) {
  const row = (await countryRows()).find(
    (each) => within(each).getByRole("rowheader").textContent === name,
  );
  if (!row) throw new Error(`No row for ${name}`);
  return row;
}

describe("the App header's Sections", () => {
  /** The header's Sections, once they show, as [name, address, current]. */
  async function sections() {
    const strip = await screen.findByRole("navigation", { name: "Sections" });
    return within(strip)
      .getAllByRole("link")
      .map((link) => [
        link.textContent,
        link.getAttribute("href"),
        link.getAttribute("aria-current"),
      ]);
  }

  /**
   * The App header's Sync, if it's offered. jsdom also calls a `<header>`
   * inside `<main>` a banner, so it's found by the Sections beside it.
   */
  const sync = () =>
    within(
      screen
        .getByRole("navigation", { name: "Sections" })
        .closest<HTMLElement>("header")!,
    ).queryByRole("link", { name: "Sync" });

  it.each([
    "/",
    "/countries/gb/2026",
    "/countries/gb/2026/holidays/new",
    "/sync",
  ])(
    "are Holidays, current, then Working weeks, with Sync, at %s",
    async (url) => {
      renderAt(url, data);

      expect(await sections()).toEqual([
        ["Holidays", "/", "page"],
        ["Working weeks", "/working-weeks", null],
      ]);
      expect(sync()).toHaveAttribute("href", "/sync");
    },
  );

  it.each(["/working-weeks", "/working-weeks/changes"])(
    "have Working weeks current, with no Sync, at %s",
    async (url) => {
      renderAt(url, data);

      expect(await sections()).toEqual([
        ["Holidays", "/", null],
        ["Working weeks", "/working-weeks", "page"],
      ]);
      expect(sync()).toBeNull();
      expect(
        screen.getByRole("heading", { level: 1, name: "Holidays" }),
      ).toBeInTheDocument();
    },
  );

  it("mark another Section at once, keeping the old page until it loads", async () => {
    renderAt("/", {
      ...data,
      listWorkingWeeks: () => new Promise<never>(() => {}),
    });
    await sections();

    fireEvent.click(screen.getByRole("link", { name: "Working weeks" }));

    await waitFor(async () =>
      expect(await sections()).toEqual([
        ["Holidays", "/", null],
        ["Working weeks", "/working-weeks", "page"],
      ]),
    );
    expect(sync()).toBeInTheDocument();
    expect(
      await screen.findByText("Loading Working weeks…"),
    ).toBeInTheDocument();
  });

  it("keep the lists' search on Holidays' own link alone", async () => {
    renderAt("/countries/gb/2026?q=uni&removed=1", data);

    expect(await sections()).toEqual([
      ["Holidays", "/?q=uni&removed=1", "page"],
      ["Working weeks", "/working-weeks", null],
    ]);
  });

  it("leave Sync without the open Country's Region", async () => {
    renderAt("/countries/gb/2026?q=uni&region=gb-sct", data);

    await sections();
    expect(sync()).toHaveAttribute("href", "/sync?q=uni");
  });
});

describe("/working-weeks", () => {
  it("shows the Working weeks tab, below the App header", async () => {
    renderAt("/working-weeks", data);

    const tabs = await screen.findByRole("navigation", {
      name: "Working weeks",
    });
    expect(
      within(tabs).getByRole("link", { name: "Working weeks" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("has a column for each day, Mon to Sun, after the Country, then its actions", async () => {
    renderAt("/working-weeks", data);

    expect(
      within(await grid())
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual([
      "Country",
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
      "Sat",
      "Sun",
      "Actions",
    ]);
  });

  it("lists the seeded Countries by name, each with its flag", async () => {
    renderAt("/working-weeks", data);

    const rows = await countryRows();
    expect(
      rows.map((row) => within(row).getByRole("rowheader").textContent),
    ).toEqual([
      "Bahrain",
      "Bangladesh",
      "Brunei",
      "Egypt",
      "Iran",
      "Israel",
      "Jordan",
      "Kuwait",
      "Nepal",
      "Oman",
      "Qatar",
      "Saudi Arabia",
      "Syria",
    ]);
    await waitFor(() => {
      for (const row of rows) {
        expect(row.querySelector('[data-slot="flag"]')).not.toBeNull();
      }
    });
  });

  it("fills each Country's working days", async () => {
    renderAt("/working-weeks", data);

    const byName = Object.fromEntries(
      (await countryRows()).map((row) => [
        within(row).getByRole("rowheader").textContent,
        workingDaysOf(row),
      ]),
    );
    expect(byName["Saudi Arabia"]).toEqual(["Mon", "Tue", "Wed", "Thu", "Sun"]);
    expect(byName["Iran"]).toEqual(["Mon", "Tue", "Wed", "Thu", "Sat", "Sun"]);
    expect(byName["Brunei"]).toEqual(["Mon", "Tue", "Wed", "Thu", "Sat"]);
  });

  it("lists a Country an Administrator set, but not a removed one", async () => {
    for (const [country, removed] of [
      ["GB", false],
      ["FR", true],
    ] as const) {
      await owner
        .insertInto("workingWeeks")
        .values({
          id: newId(),
          country,
          days: [1, 2, 3, 4, 5],
          removed,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        })
        .execute();
    }
    renderAt("/working-weeks", data);

    const names = (await countryRows()).map(
      (row) => within(row).getByRole("rowheader").textContent,
    );
    expect(names).toContain("United Kingdom");
    expect(names).not.toContain("France");
  });
});

describe("a Working week's day toggles", () => {
  it("are a toggle button for each day, labelled with its Country and day, pressed for a Working day", async () => {
    renderAt("/working-weeks", data);

    const row = await rowOf("Saudi Arabia");
    expect(
      within(row)
        .getAllByRole("button")
        .map((button) => [
          button.getAttribute("aria-label"),
          button.getAttribute("aria-pressed"),
        ]),
    ).toEqual([
      ["Saudi Arabia, Monday", "true"],
      ["Saudi Arabia, Tuesday", "true"],
      ["Saudi Arabia, Wednesday", "true"],
      ["Saudi Arabia, Thursday", "true"],
      ["Saudi Arabia, Friday", "false"],
      ["Saudi Arabia, Saturday", "false"],
      ["Saudi Arabia, Sunday", "true"],
      // Then the row's Remove, no toggle.
      ["Remove Saudi Arabia", null],
    ]);
  });

  it("makes a day working on a click, saving it, with a toast", async () => {
    await list("GB", [1, 2, 3, 4, 5]);
    renderAt("/working-weeks", data);

    fireEvent.click(
      within(await rowOf("United Kingdom")).getByRole("button", {
        name: "United Kingdom, Saturday",
      }),
    );

    expect(await findToast("status")).toHaveTextContent(
      "Saturday is now a Working day in United Kingdom",
    );
    expect(await listedWeek(data, "GB")).toEqual({
      country: "GB",
      days: [1, 2, 3, 4, 5, 6],
    });
    expect(
      within(await rowOf("United Kingdom")).getByRole("button", {
        name: "United Kingdom, Saturday",
      }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(location()).toBe("/working-weeks");
  });

  it("makes a day not working on a click, saving it, with a toast", async () => {
    await list("GB", [1, 2, 3, 4, 5]);
    renderAt("/working-weeks", data);

    fireEvent.click(
      within(await rowOf("United Kingdom")).getByRole("button", {
        name: "United Kingdom, Friday",
      }),
    );

    expect(await findToast("status")).toHaveTextContent(
      "Friday is no longer a Working day in United Kingdom",
    );
    expect(await listedWeek(data, "GB")).toEqual({
      country: "GB",
      days: [1, 2, 3, 4],
    });
    expect(workingDaysOf(await rowOf("United Kingdom"))).toEqual([
      "Mon",
      "Tue",
      "Wed",
      "Thu",
    ]);
  });

  it("refuses to untick a Country's last Working day, with a toast saying why", async () => {
    await list("GB", [3]);
    renderAt("/working-weeks", data);

    fireEvent.click(
      within(await rowOf("United Kingdom")).getByRole("button", {
        name: "United Kingdom, Wednesday",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t change Wednesday in United Kingdom: it’s its last Working day",
    );
    await waitFor(async () =>
      expect(workingDaysOf(await rowOf("United Kingdom"))).toEqual(["Wed"]),
    );
    expect(await listedWeek(data, "GB")).toEqual({
      country: "GB",
      days: [3],
    });
  });

  it("sets a day to what it was clicked to become, not flipping what a colleague saved meanwhile", async () => {
    await list("GB", [1, 2, 3, 4, 5]);
    renderAt("/working-weeks", data);
    const saturday = within(await rowOf("United Kingdom")).getByRole("button", {
      name: "United Kingdom, Saturday",
    });
    await data.setWorkingDay("GB", 6, true);

    fireEvent.click(saturday);

    expect(await findToast("status")).toHaveTextContent(
      "Saturday is now a Working day in United Kingdom",
    );
    expect(await listedWeek(data, "GB")).toEqual({
      country: "GB",
      days: [1, 2, 3, 4, 5, 6],
    });
  });

  it("refuses a Country removed meanwhile, with a toast, and takes its row away", async () => {
    await list("GB", [1, 2, 3, 4, 5]);
    renderAt("/working-weeks", data);
    const saturday = within(await rowOf("United Kingdom")).getByRole("button", {
      name: "United Kingdom, Saturday",
    });
    await owner
      .updateTable("workingWeeks")
      .set({ removed: true })
      .where("country", "=", "GB")
      .execute();

    fireEvent.click(saturday);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t change Saturday in United Kingdom: it isn’t listed",
    );
    await waitFor(async () =>
      expect(
        (await countryRows()).map(
          (row) => within(row).getByRole("rowheader").textContent,
        ),
      ).not.toContain("United Kingdom"),
    );
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])(
    "keeps the day as it was when %s, with an error toast",
    async (_, server) => {
      renderAt("/working-weeks", data, { server });

      fireEvent.click(
        within(await rowOf("Saudi Arabia")).getByRole("button", {
          name: "Saudi Arabia, Friday",
        }),
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn’t save Saudi Arabia: something went wrong. Try again.",
      );
      expect(queryToast("status")).not.toBeInTheDocument();
      await waitFor(async () =>
        expect(
          within(await rowOf("Saudi Arabia")).getByRole("button", {
            name: "Saudi Arabia, Friday",
          }),
        ).toHaveAttribute("aria-pressed", "false"),
      );
      expect(await listedWeek(data, "SA")).toEqual({
        country: "SA",
        days: [1, 2, 3, 4, 7],
      });
    },
  );
});
