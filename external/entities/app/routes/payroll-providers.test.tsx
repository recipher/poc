import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt, shownAt } from "../test/render";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

const recipherPayroll = "01KJ4M8Z2B3W5Q6R7T8V9PP001";
const lohnwerk = "01KJ4M8Z2B3W5Q6R7T8V9PP005";

/** Leaves only the seeded Payroll providers. */
afterEach(async () => {
  await owner
    .deleteFrom("payrollProviders")
    .where("id", "not like", "01KJ4M8Z2B3W5Q6R7T8V9PP%")
    .execute();
});

/** Adds an Archived External Payroll provider, by System. */
async function addArchived(name: string, country: Country = "GB") {
  const id = newId();
  await owner
    .insertInto("payrollProviders")
    .values({
      id,
      name,
      kind: "external",
      country,
      archived: true,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

/** The list column. */
const list = () => screen.findByRole("region", { name: "Payroll Providers" });

/** The rows' links, once they show. */
async function rows() {
  return within(
    await within(await list()).findByRole("list", {
      name: "Payroll providers",
    }),
  ).getAllByRole("link");
}

/** The names the list shows. */
async function shownNames() {
  return (await rows()).map(
    (row) => row.querySelector("[data-name]")!.textContent,
  );
}

/** Opens the list's dropdown labelled `label` and picks `option`. */
async function pick(label: string, option: string) {
  fireEvent.keyDown(
    within(await list()).getByRole("combobox", { name: label }),
    {
      key: "Enter",
    },
  );
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

/** The details in the header of the page whose title is `heading`, by label. */
function detailsOf(heading: HTMLElement) {
  const header = heading.closest("header")!;
  return Object.fromEntries(
    [...header.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling!.textContent,
    ]),
  );
}

describe("/providers", () => {
  it("lists the open Payroll providers by name, each with its flag, name and kind", async () => {
    renderAt("/providers?size=20", data);

    expect(await shownNames()).toEqual([
      "Liffey Payroll Bureau",
      "Lohnwerk GmbH",
      "Northgate Payroll Services",
      "Recipher Payroll",
      "Recipher Payroll NL",
    ]);
    const [first, , , recipher] = await rows();
    expect(
      await within(first!).findByRole("img", { name: "Ireland" }),
    ).toBeVisible();
    expect(first).toHaveTextContent("External");
    expect(recipher).toHaveTextContent("Internal");
    expect(recipher).toHaveAttribute(
      "href",
      `/providers/${recipherPayroll}?size=20`,
    );
  });

  it("asks to select a payroll provider beside the list", async () => {
    renderAt("/providers", data);

    expect(await screen.findByText("Select a payroll provider")).toBeVisible();
  });

  it("has Add payroll provider in the App header, keeping the query", async () => {
    renderAt("/providers?country=GB&kind=external", data);

    await list();
    expect(
      screen.getByRole("link", { name: "Add payroll provider" }),
    ).toHaveAttribute("href", "/providers/new?country=GB&kind=external");
  });

  it("searches names from the query, ignoring case", async () => {
    renderAt("/providers?q=RECIPHER", data);

    expect(await shownNames()).toEqual([
      "Recipher Payroll",
      "Recipher Payroll NL",
    ]);
    expect(
      within(await list()).getByRole("searchbox", {
        name: "Search payroll providers",
      }),
    ).toHaveValue("RECIPHER");
  });

  it("says when nothing matches the search", async () => {
    renderAt("/providers?q=zzz", data);

    expect(
      await within(await list()).findByText(/No payroll providers match/),
    ).toBeVisible();
  });

  it("offers All countries, then each Country with a Payroll provider by name", async () => {
    renderAt("/providers", data);

    fireEvent.keyDown(
      within(await list()).getByRole("combobox", { name: "Country" }),
      { key: "Enter" },
    );
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "All countries",
      "Germany",
      "Ireland",
      "Netherlands",
      "United Kingdom",
    ]);
  });

  it("filters to a Country, keeping the rest of the query and starting at the first page", async () => {
    renderAt("/providers?q=payroll&page=2&size=2", data);

    await pick("Country", "United Kingdom");

    await waitFor(() =>
      expect(location()).toBe("/providers?q=payroll&country=GB&size=2"),
    );
    await waitFor(async () =>
      expect(await shownNames()).toEqual([
        "Northgate Payroll Services",
        "Recipher Payroll",
      ]),
    );
  });

  it("filters by kind, and back to All", async () => {
    renderAt("/providers?kind=internal", data);

    expect(await shownNames()).toEqual([
      "Recipher Payroll",
      "Recipher Payroll NL",
    ]);
    expect(
      within(await list()).getByRole("combobox", { name: "Kind" }),
    ).toHaveTextContent("Internal");

    await pick("Kind", "External");
    await waitFor(() => expect(location()).toBe("/providers?kind=external"));
    await waitFor(async () =>
      expect(await shownNames()).toEqual([
        "Liffey Payroll Bureau",
        "Lohnwerk GmbH",
        "Northgate Payroll Services",
      ]),
    );

    await pick("Kind", "All kinds");
    await waitFor(() => expect(location()).toBe("/providers"));
  });

  it("reads a malformed country, kind, page or size as its default", async () => {
    renderAt("/providers?country=XX&kind=agency&page=x&size=y", data);

    expect(await shownNames()).toHaveLength(5);
    expect(within(await list()).getByText("Page 1 of 1")).toBeVisible();
    const [first] = await rows();
    expect(first).toHaveAttribute(
      "href",
      expect.not.stringMatching(/country|kind|page|size/),
    );
  });

  it("shows the last page for one past the end", async () => {
    renderAt("/providers?page=9&size=2", data);

    expect(await within(await list()).findByText("Page 3 of 3")).toBeVisible();
    expect(await shownNames()).toEqual(["Recipher Payroll NL"]);
  });

  it("pages, Previous and Next keeping the query", async () => {
    renderAt("/providers?q=l&kind=external&page=2&size=1", data);

    const pager = within(await list()).getByRole("navigation", {
      name: "Pages",
    });
    expect(within(pager).getByText("Page 2 of 3")).toBeVisible();
    expect(
      within(pager).getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", "/providers?q=l&kind=external&size=1");
    expect(
      within(pager).getByRole("link", { name: "Next page" }),
    ).toHaveAttribute("href", "/providers?q=l&kind=external&page=3&size=1");
  });

  it("leaves Archived ones out, and Show archived lists only them, keeping the query", async () => {
    await addArchived("Defunct Payroll");
    renderAt("/providers?country=GB", data);

    expect(await shownNames()).toEqual([
      "Northgate Payroll Services",
      "Recipher Payroll",
    ]);
    fireEvent.click(
      within(await list()).getByRole("link", { name: "Show archived" }),
    );

    await waitFor(() =>
      expect(location()).toBe("/providers?country=GB&archived"),
    );
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Defunct Payroll"]),
    );
    expect(
      within(await list()).getByRole("link", { name: "Hide archived" }),
    ).toHaveAttribute("href", "/providers?country=GB");
  });

  it("shows the list alone below md, and beside the selection from md", async () => {
    renderAt("/providers", data);

    const column = await list();
    const selected = screen.getByRole("region", {
      name: "Selected payroll provider",
    });
    expect(shownAt(column)).toEqual({ sm: true, md: true, lg: true });
    expect(shownAt(selected)).toEqual({ sm: false, md: true, lg: true });
  });
});

describe("/providers/:id", () => {
  it("opens beside the list, highlighting its row, with its header and its Used by tab", async () => {
    renderAt(`/providers/${lohnwerk}?kind=external`, data);

    const page = await screen.findByRole("article");
    const heading = within(page).getByRole("heading", {
      level: 2,
      name: "Lohnwerk GmbH",
    });
    expect(detailsOf(heading)).toEqual({
      Country: "Bavaria, Germany",
      "Overseas basis": "None",
    });
    // Its kind is a badge beside its name.
    expect(heading.parentElement).toHaveTextContent(/^Lohnwerk GmbHExternal$/);
    const tabs = within(
      within(page).getByRole("navigation", { name: "Payroll provider" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Used by",
      "Members",
      "Overseas basis",
      "Holidays",
      "Changes",
    ]);
    expect(tabs[0]).toHaveAttribute("aria-current", "page");
    expect(tabs[0]).toHaveAttribute(
      "href",
      `/providers/${lohnwerk}?kind=external`,
    );
    expect(tabs[4]).toHaveAttribute(
      "href",
      `/providers/${lohnwerk}/changes?kind=external`,
    );
    expect(
      within(page).getByText(
        "No legal entity or pay group uses this payroll provider yet.",
      ),
    ).toBeVisible();

    const highlighted = (await rows()).filter(
      (row) => row.getAttribute("aria-current") === "page",
    );
    expect(highlighted.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Lohnwerk GmbH"),
    ]);
  });

  it("shows its Region and Country with its flag", async () => {
    renderAt(`/providers/${recipherPayroll}`, data);

    const page = await screen.findByRole("article");
    const country = page.querySelector('[data-slot="country-and-region"]')!;
    expect(country).toHaveTextContent(/^England, United Kingdom$/);
    expect(country.querySelector("svg, img")).not.toBeNull();
  });

  it("opens an Archived one with Show archived off, badged, with no row highlighted", async () => {
    const id = await addArchived("Defunct Payroll");
    renderAt(`/providers/${id}`, data);

    const page = await screen.findByRole("article");
    expect(
      within(page).getByRole("heading", { level: 2, name: "Defunct Payroll" }),
    ).toBeVisible();
    expect(within(page).getByText("Archived")).toBeVisible();
    expect(
      (await rows()).filter((row) => row.hasAttribute("aria-current")),
    ).toEqual([]);
  });

  it("is not found for an unknown id, linking back to the list with its query", async () => {
    renderAt(`/providers/${newId()}?q=x`, data);

    expect(
      await screen.findByRole("heading", {
        name: "Payroll provider not found",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "All payroll providers" }),
    ).toHaveAttribute("href", "/providers?q=x");
  });

  it("is not found for a malformed id", async () => {
    renderAt("/providers/not-an-id", data);

    expect(
      await screen.findByRole("heading", {
        name: "Payroll provider not found",
      }),
    ).toBeVisible();
  });

  it("is not found for a malformed id on its Changes tab", async () => {
    renderAt("/providers/not-an-id/changes", data);

    expect(
      await screen.findByRole("heading", {
        name: "Payroll provider not found",
      }),
    ).toBeVisible();
  });

  it("shows itself alone below md, and beside the list from md", async () => {
    renderAt(`/providers/${lohnwerk}`, data);

    await screen.findByRole("article");
    const column = screen.getByRole("region", { name: "Payroll Providers" });
    const selected = screen.getByRole("region", {
      name: "Selected payroll provider",
    });
    expect(shownAt(column)).toEqual({ sm: false, md: true, lg: true });
    expect(shownAt(selected)).toEqual({ sm: true, md: true, lg: true });
  });
});

describe("/providers/:id/changes", () => {
  it("shows its History, its Added Change with its name, kind and Country", async () => {
    renderAt(`/providers/${recipherPayroll}/changes?q=recipher`, data);

    const page = await screen.findByRole("article");
    const tabs = within(
      within(page).getByRole("navigation", { name: "Payroll provider" }),
    ).getAllByRole("link");
    expect(tabs[3]).toHaveAttribute("aria-current", "page");
    const changes = within(
      await within(page).findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(changes).toHaveLength(1);
    expect(changes[0]).toHaveTextContent(/^Added\s*System/);
    const fields = changes[0]!.querySelector('dl[aria-label="Fields"]')!;
    expect(
      Object.fromEntries(
        [...fields.querySelectorAll("dt")].map((label) => [
          label.textContent,
          label.nextElementSibling!.textContent,
        ]),
      ),
    ).toEqual({
      Name: "Recipher Payroll",
      Kind: "Internal",
      Country: "United Kingdom",
      Region: "England",
      Archived: "No",
    });
  });

  it("shows a provider's own Add, by the User, newest first", async () => {
    const added = await data.addPayrollProvider({
      name: "Paie Parisienne",
      kind: "external",
      country: "FR",
      region: null,
    });
    if (!added.ok) throw new Error(added.failure);
    renderAt(`/providers/${added.value.id}/changes`, data);

    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(changes[0]).toHaveTextContent(/^Added\s*Alice/);
  });
});

describe("the Sections", () => {
  /** The strip, once it shows. */
  const strip = () => screen.findByRole("navigation", { name: "Sections" });

  it("reads Legal Entities · Payroll Providers · Milestones · Schedules · Settings · Operations Teams", async () => {
    renderAt("/providers", data);

    expect(
      within(await strip())
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Legal Entities",
      "Payroll Providers",
      "Milestones",
      "Schedules",
      "Settings",
      "Operations Teams",
    ]);
  });

  it("links Payroll Providers, the current section, keeping its query, and Legal Entities without it", async () => {
    renderAt(`/providers/${lohnwerk}?q=lohn&country=DE`, data);

    const live = within(await strip()).getByRole("link", {
      name: "Payroll Providers",
    });
    expect(live).toHaveAttribute("href", "/providers?q=lohn&country=DE");
    expect(live).toHaveAttribute("aria-current", "page");
    expect(
      within(await strip()).getByRole("link", { name: "Legal Entities" }),
    ).toHaveAttribute("href", "/entities");
  });

  it("links Payroll Providers without the Legal Entities list's query", async () => {
    renderAt("/entities?q=harbour&belongs-to=internal", data);

    expect(
      within(await strip()).getByRole("link", { name: "Payroll Providers" }),
    ).toHaveAttribute("href", "/providers");
  });
});
