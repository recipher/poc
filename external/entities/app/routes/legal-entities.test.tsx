import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { recipherPayroll } from "../test/payroll-providers";
import { location, renderAt, shownAt } from "../test/render";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";
const cobalt = "01KHHVYC00NXFW6B26SM9D5VRJ";
const harbour = "01KJRFX500SHZX7MWT5JRFK92V";
const harbourBrazil = "01KJRQKXA0D619QC71HD0E262Y";

/** Some cases Archive an Account or add an Archived Legal Entity. */
afterEach(async () => {
  await owner
    .updateTable("accountCopies")
    .set({ archived: false })
    .where("archived", "=", true)
    .execute();
  await owner
    .deleteFrom("legalEntities")
    .where("archived", "=", true)
    .execute();
});

/** The list column. */
const list = () => screen.findByRole("region", { name: "Legal Entities" });

/** The rows' links, by their text, once they show. */
async function rows() {
  const column = await list();
  const links = within(
    await within(column).findByRole("list", { name: "Legal Entities" }),
  ).getAllByRole("link");
  return links;
}

/** The legal names the list shows. */
async function shownNames() {
  return (await rows()).map(
    (row) => row.querySelector("[data-legal-name]")!.textContent,
  );
}

/**
 * The details in the header of the page whose title is `heading`, by label.
 */
function detailsOf(heading: HTMLElement) {
  const header = heading.closest("header")!;
  return Object.fromEntries(
    [...header.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling!.textContent,
    ]),
  );
}

/** Opens the Belongs-to dropdown and picks `option`. */
async function pickBelongsTo(option: string) {
  fireEvent.keyDown(
    within(await list()).getByRole("combobox", { name: "Belongs to" }),
    { key: "Enter" },
  );
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

describe("/", () => {
  it("redirects to the Legal Entities, keeping the search", async () => {
    renderAt("/?q=recipher&page=2", data);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Legal Entities" }),
    ).toBeVisible();
    expect(location()).toBe("/entities?q=recipher&page=2");
  });
});

describe("/entities", () => {
  it("lists the Legal Entities in use, each with its flag, legal name and whom it belongs to", async () => {
    renderAt("/entities?size=20", data);

    const [first, , third] = await rows();
    expect(first).toHaveTextContent("Acme Construction Ireland Ltd");
    expect(
      await within(first!).findByRole("img", { name: "Ireland" }),
    ).toBeVisible();
    expect(first).toHaveTextContent("Acme Construction");
    expect(third).toHaveAttribute(
      "href",
      "/entities/01KJDNKQ5538NDAC7GTNTBF3TS?size=20",
    );
    const recipher = (await rows()).at(-1)!;
    expect(recipher).toHaveTextContent("Recipher Ltd");
    expect(recipher).toHaveTextContent("Internal");
    expect(await shownNames()).toHaveLength(12);
  });

  it("shows each one's Operations team, with no filter for it", async () => {
    renderAt("/entities?size=20", data);

    const teams = (await rows()).map(
      (row) => row.querySelector("[data-operations-team]")?.textContent,
    );
    expect(teams).toEqual([
      "UK Payroll Team",
      "UK Payroll Team",
      "Scotland Payroll Team",
      "UK Payroll Team",
      "UK Payroll Team",
      "UK Payroll Team",
      "UK Payroll Team",
      "UK Payroll Team",
      "Portugal Payroll Team",
      "Portugal Payroll Team",
      "Netherlands Payroll Team",
      "UK Payroll Team",
    ]);
    expect(
      within(await list()).queryByRole("combobox", {
        name: /operations team/i,
      }),
    ).toBeNull();
  });

  it("asks to select a legal entity beside the list", async () => {
    renderAt("/entities", data);

    expect(await screen.findByText("Select a legal entity")).toBeVisible();
  });

  it("has Add legal entity in the App header", async () => {
    renderAt("/entities", data);

    await list();
    expect(
      screen.getByRole("link", { name: "Add legal entity" }),
    ).toHaveAttribute("href", "/entities/new");
  });

  it("searches legal names and registration numbers from the query", async () => {
    renderAt("/entities?q=509123456", data);

    expect(await shownNames()).toEqual([
      "Granite & Co Pty Ltd",
      "Harbour Property Group Portugal, Lda.",
    ]);
    expect(
      within(await list()).getByRole("searchbox", {
        name: "Search legal entities",
      }),
    ).toHaveValue("509123456");
  });

  it("says when nothing matches the search", async () => {
    renderAt("/entities?q=zzz", data);

    expect(
      await within(await list()).findByText(/No legal entities match/),
    ).toBeVisible();
  });

  it("offers All, Internal, then each Account by name, marking Archived ones", async () => {
    await owner
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", cobalt)
      .execute();
    renderAt("/entities", data);

    fireEvent.keyDown(
      within(await list()).getByRole("combobox", { name: "Belongs to" }),
      { key: "Enter" },
    );
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "All",
      "Internal",
      "Acme Construction",
      "Brightside Homes",
      "Cobalt Facilities (archived)",
      "Dunmore Estates",
      "Evergreen Maintenance",
      "Fairway Lettings",
      "Granite & Co",
      "Harbour Property Group",
    ]);
  });

  it("filters to an Account, keeping the rest of the query and starting at the first page", async () => {
    renderAt("/entities?q=ltd&page=2&size=2", data);

    await pickBelongsTo("Acme Construction");

    await waitFor(() =>
      expect(location()).toBe(`/entities?q=ltd&size=2&belongs-to=${acme}`),
    );
    await waitFor(async () =>
      expect(await shownNames()).toEqual([
        "Acme Construction Ireland Ltd",
        "Acme Construction Ltd",
      ]),
    );
  });

  it("filters to the Internal ones, and back to All", async () => {
    renderAt("/entities?belongs-to=internal", data);

    expect(await shownNames()).toEqual(["Recipher B.V.", "Recipher Ltd"]);
    expect(
      within(await list()).getByRole("combobox", { name: "Belongs to" }),
    ).toHaveTextContent("Internal");

    await pickBelongsTo("All");

    await waitFor(() => expect(location()).toBe("/entities"));
  });

  it("lists an Archived Account's Legal Entities when filtered to it", async () => {
    await owner
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", harbour)
      .execute();
    renderAt(`/entities?belongs-to=${harbour}`, data);

    expect(await shownNames()).toEqual([
      "Harbour Property Group Ltda.",
      "Harbour Property Group Portugal, Lda.",
    ]);
  });

  it("falls back to All for a belongs-to it doesn't know", async () => {
    renderAt(`/entities?q=recipher&belongs-to=${newId()}`, data);

    await waitFor(() => expect(location()).toBe("/entities?q=recipher"));
    expect(await shownNames()).toEqual(["Recipher B.V.", "Recipher Ltd"]);
  });

  it("falls back to All for a malformed belongs-to", async () => {
    renderAt("/entities?belongs-to=acme&size=20", data);

    expect(await shownNames()).toHaveLength(12);
    const [first] = await rows();
    expect(first).toHaveAttribute(
      "href",
      expect.not.stringContaining("belongs-to"),
    );
  });

  it("falls back to the first page for a malformed one", async () => {
    renderAt("/entities?page=x&size=5", data);
    expect(await within(await list()).findByText("Page 1 of 3")).toBeVisible();
  });

  it("shows the last page for one past the end", async () => {
    renderAt("/entities?page=9&size=5", data);

    expect(await within(await list()).findByText("Page 3 of 3")).toBeVisible();
    expect(await shownNames()).toEqual(["Recipher B.V.", "Recipher Ltd"]);
  });

  it("pages, Previous and Next keeping the query", async () => {
    renderAt(`/entities?q=a&page=2&size=2&belongs-to=${acme}`, data);

    const pager = within(await list()).getByRole("navigation", {
      name: "Pages",
    });
    expect(within(pager).getByText("Page 2 of 2")).toBeVisible();
    expect(
      within(pager).getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", `/entities?q=a&size=2&belongs-to=${acme}`);
  });

  it("leaves Archived ones out, and Show archived lists only them, keeping the query", async () => {
    await owner
      .insertInto("legalEntities")
      .values({
        id: newId(),
        legalName: "Recipher GmbH",
        country: "DE",
        registrationNumber: null,
        accountId: null,
        payrollProviderId: recipherPayroll,
        archived: true,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    renderAt("/entities?q=recipher&belongs-to=internal", data);

    expect(await shownNames()).toEqual(["Recipher B.V.", "Recipher Ltd"]);
    fireEvent.click(
      within(await list()).getByRole("link", { name: "Show archived" }),
    );

    await waitFor(() =>
      expect(location()).toBe(
        "/entities?q=recipher&archived&belongs-to=internal",
      ),
    );
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Recipher GmbH"]),
    );
    expect(
      within(await list()).getByRole("link", { name: "Hide archived" }),
    ).toHaveAttribute("href", "/entities?q=recipher&belongs-to=internal");
  });

  it("never says owner", async () => {
    renderAt(`/entities?belongs-to=${acme}`, data);

    await rows();
    expect(screen.getByRole("main")).not.toHaveTextContent(/owner/i);
  });

  it("shows the list alone below md, and beside the selection from md", async () => {
    renderAt("/entities", data);

    const column = await list();
    const selected = screen.getByRole("region", {
      name: "Selected legal entity",
    });
    expect(shownAt(column)).toEqual({ sm: true, md: true, lg: true });
    expect(shownAt(selected)).toEqual({ sm: false, md: true, lg: true });
  });
});

describe("/entities/:id", () => {
  it("opens beside the list, highlighting its row, with its header, its details and its Pay groups", async () => {
    renderAt(`/entities/${harbourBrazil}?belongs-to=${harbour}`, data);

    const page = await screen.findByRole("article");
    const heading = within(page).getByRole("heading", {
      level: 2,
      name: "Harbour Property Group Ltda.",
    });
    expect(heading).toBeVisible();
    expect(detailsOf(heading)).toEqual({
      "Belongs to": "Harbour Property Group",
      Country: "Brazil",
      "Payroll provider": "Recipher Payroll",
      "Operations team": "Portugal Payroll Team",
      "Registration number": "None",
      "Pay group": "Monthly · paid 5 days after the period ends",
    });
    // No badge for whom it belongs to beside its name.
    expect(heading.parentElement).toHaveTextContent(
      /^Harbour Property Group Ltda\.$/,
    );
    const tabs = within(
      within(page).getByRole("navigation", { name: "Legal entity" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Pay groups",
      "Supplementary cycles",
      "Workers",
      "Holidays",
      "Changes",
    ]);
    expect(tabs[0]).toHaveAttribute("aria-current", "page");
    expect(tabs[0]).toHaveAttribute(
      "href",
      `/entities/${harbourBrazil}?belongs-to=${harbour}`,
    );
    expect(
      await within(page).findByRole("list", { name: "Pay groups" }),
    ).toBeVisible();

    const highlighted = (await rows()).filter(
      (row) => row.getAttribute("aria-current") === "page",
    );
    expect(highlighted.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Harbour Property Group Ltda."),
    ]);
  });

  it("links its Operations team to the team's page in Operations Teams", async () => {
    renderAt(`/entities/${harbourBrazil}`, data);

    const page = await screen.findByRole("article");
    expect(
      await within(page).findByRole("link", { name: "Portugal Payroll Team" }),
    ).toHaveAttribute("href", "/teams/01KJ4M8Z2B3W5Q6R7T8V9TM004");
  });

  it("shows None for the Operations team of one from before Operations teams", async () => {
    const id = newId();
    await owner
      .insertInto("legalEntities")
      .values({
        id,
        legalName: "Teamless GmbH",
        country: "DE",
        registrationNumber: null,
        accountId: null,
        payrollProviderId: recipherPayroll,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    renderAt(`/entities/${id}`, data);

    const page = await screen.findByRole("article");
    const heading = within(page).getByRole("heading", { level: 2 });
    expect(detailsOf(heading)).toMatchObject({ "Operations team": "None" });
  });

  it("shows an Internal one's details, Internal not a link", async () => {
    renderAt("/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZA1", data, {
      shellOrigin: "https://shell.example",
    });

    const page = await screen.findByRole("article");
    const heading = within(page).getByRole("heading", { level: 2 });
    expect(detailsOf(heading)).toEqual({
      "Belongs to": "Internal",
      Country: "United Kingdom",
      "Payroll provider": "Recipher Payroll",
      "Operations team": "UK Payroll Team",
      "Registration number": "09876543",
      "Pay groups": "2: Monthly salaried, Weekly hourly",
    });
    expect(within(page).queryByRole("link", { name: "Internal" })).toBeNull();
    expect(screen.getByRole("main")).not.toHaveTextContent(/owner/i);
  });

  it("links whom it belongs to to the Account in Account, through the Shell", async () => {
    renderAt(`/entities/${harbourBrazil}`, data, {
      shellOrigin: "https://shell.example",
    });

    const page = await screen.findByRole("article");
    const link = await within(page).findByRole("link", {
      name: "Harbour Property Group",
    });
    expect(link).toHaveAttribute(
      "href",
      `https://shell.example/account/accounts/${harbour}/legal-entities`,
    );
    expect(link).toHaveAttribute("target", "_top");
  });

  it("disables the link to the Account in Isolation", async () => {
    renderAt(`/entities/${harbourBrazil}`, data);

    const page = await screen.findByRole("article");
    const link = await within(page).findByRole("link", {
      name: "Harbour Property Group",
    });
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).not.toHaveAttribute("href");
  });

  it("opens an Archived one with Show archived off, with no row highlighted", async () => {
    const id = newId();
    await owner
      .insertInto("legalEntities")
      .values({
        id,
        legalName: "Recipher GmbH",
        country: "DE",
        registrationNumber: "HRB 204118",
        accountId: null,
        payrollProviderId: recipherPayroll,
        archived: true,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    renderAt(`/entities/${id}`, data);

    const page = await screen.findByRole("article");
    expect(
      within(page).getByRole("heading", { level: 2, name: "Recipher GmbH" }),
    ).toBeVisible();
    expect(within(page).getByText("Archived")).toBeVisible();
    expect(
      (await rows()).filter((row) => row.hasAttribute("aria-current")),
    ).toEqual([]);
  });

  it("is not found for an unknown id", async () => {
    renderAt(`/entities/${newId()}?q=x`, data);

    expect(
      await screen.findByRole("heading", { name: "Legal entity not found" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "All legal entities" }),
    ).toHaveAttribute("href", "/entities?q=x");
  });

  it("is not found for a malformed id", async () => {
    renderAt("/entities/not-an-id", data);

    expect(
      await screen.findByRole("heading", { name: "Legal entity not found" }),
    ).toBeVisible();
  });

  it("is not found for a path under it it has no page for", async () => {
    renderAt(`/entities/${harbourBrazil}/milestones`, data);

    expect(await screen.findByText("Error page")).toBeVisible();
  });

  it("shows itself alone below md, and beside the list from md", async () => {
    renderAt(`/entities/${harbourBrazil}`, data);

    await screen.findByRole("article");
    const column = screen.getByRole("region", { name: "Legal Entities" });
    const selected = screen.getByRole("region", {
      name: "Selected legal entity",
    });
    expect(shownAt(column)).toEqual({ sm: false, md: true, lg: true });
    expect(shownAt(selected)).toEqual({ sm: true, md: true, lg: true });
  });
});

describe("the Sections", () => {
  it("reads Legal Entities · Payroll Providers · Milestones · Schedules · Settings · Operations Teams", async () => {
    renderAt("/entities", data);

    const strip = await screen.findByRole("navigation", { name: "Sections" });
    expect(
      within(strip)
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

  it("links Legal Entities, the current section, keeping the query", async () => {
    renderAt(
      `/entities/${harbourBrazil}?q=harbour&belongs-to=${harbour}`,
      data,
    );

    const strip = await screen.findByRole("navigation", { name: "Sections" });
    const live = within(strip).getByRole("link", { name: "Legal Entities" });
    expect(live).toHaveAttribute(
      "href",
      `/entities?q=harbour&belongs-to=${harbour}`,
    );
    expect(live).toHaveAttribute("aria-current", "page");
  });

  it("links every section, Schedules without the Legal Entities list's query", async () => {
    renderAt("/entities?q=acme", data);

    const strip = await screen.findByRole("navigation", { name: "Sections" });
    expect(
      within(strip)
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
    expect(
      within(strip).getByRole("link", { name: "Schedules" }),
    ).toHaveAttribute("href", "/schedules");
  });
});
