import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { renderAt } from "../test/render";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** Leaves only the seeded Working weeks. */
afterEach(async () => {
  await owner
    .deleteFrom("workingWeeks")
    .where("country", "in", ["GB", "FR"])
    .execute();
});

/** The Working weeks grid, once it shows. */
const grid = () => screen.findByRole("table", { name: "Working weeks" });

/** The grid's body rows: one per Country. */
async function countryRows() {
  return within(await grid())
    .getAllByRole("row")
    .filter((row) => within(row).queryByRole("rowheader"));
}

/** The days a row shows as working, by their column's name. */
function workingDaysOf(row: HTMLElement) {
  const columns = within(row.closest("table")!)
    .getAllByRole("columnheader")
    .slice(1)
    .map((header) => header.textContent);
  return within(row)
    .getAllByRole("cell")
    .flatMap((cell, at) =>
      cell.textContent === "Working day" ? [columns[at]] : [],
    );
}

describe("the sections strip", () => {
  /** The strip, once it shows. */
  const strip = () => screen.findByRole("navigation", { name: "Sections" });

  it("links Settings, live, to /settings, and greys Schedules", async () => {
    renderAt("/entities", data);

    const settings = within(await strip()).getByRole("link", {
      name: "Settings",
    });
    expect(settings).toHaveAttribute("href", "/settings");
    const schedules = within(await strip()).getByText("Schedules");
    expect(schedules).toHaveAttribute("aria-disabled", "true");
    expect(
      within(await strip()).queryByRole("link", { name: "Schedules" }),
    ).toBeNull();
  });

  it("marks Settings current on its pages, with no query, and the other sections without theirs", async () => {
    renderAt("/settings?q=x", data);

    const settings = within(await strip()).getByRole("link", {
      name: "Settings",
    });
    expect(settings).toHaveAttribute("href", "/settings");
    expect(settings).toHaveAttribute("aria-current", "page");
    expect(
      within(await strip()).getByRole("link", { name: "Legal Entities" }),
    ).toHaveAttribute("href", "/entities");
  });
});

describe("/settings", () => {
  it("opens on the Working weeks tab, under the Settings heading", async () => {
    renderAt("/settings", data);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Settings" }),
    ).toBeVisible();
    const tabs = screen.getByRole("navigation", { name: "Settings" });
    expect(
      within(tabs).getByRole("link", { name: "Working weeks" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("has a column for each day, Mon to Sun, after the Country", async () => {
    renderAt("/settings", data);

    expect(
      within(await grid())
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Country", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  });

  it("lists the seeded Countries by name, each with its flag", async () => {
    renderAt("/settings", data);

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
    renderAt("/settings", data);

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
    renderAt("/settings", data);

    const names = (await countryRows()).map(
      (row) => within(row).getByRole("rowheader").textContent,
    );
    expect(names).toContain("United Kingdom");
    expect(names).not.toContain("France");
  });
});
