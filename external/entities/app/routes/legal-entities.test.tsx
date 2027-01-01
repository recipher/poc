import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import {
  chips,
  fieldsOf,
  linksIn,
  openFilters,
  optionsOf,
  pick,
  rowsIn,
  titlesIn,
  toggleArchived,
} from "../test/list";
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

const list = () => screen.findByRole("region", { name: "Legal Entities" });

const rows = () => linksIn("Legal Entities");

const shownNames = () => titlesIn("Legal Entities");

function detailsOf(heading: HTMLElement) {
  const header = heading.closest("header")!;
  return Object.fromEntries(
    [...header.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling!.textContent,
    ]),
  );
}

const pickBelongsTo = (option: string) => pick("Belongs to", option);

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

    const teams = (await rowsIn("Legal Entities")).map(
      (row) => fieldsOf(row)[2],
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
    await openFilters();
    expect(
      screen
        .getAllByRole("combobox")
        .map(
          (control) => (control as HTMLButtonElement).labels[0]!.textContent,
        ),
    ).toEqual(["Belongs to"]);
  });

  it("asks to choose a Legal Entity beside the list", async () => {
    renderAt("/entities", data);

    expect(await screen.findByText("Choose a Legal Entity")).toBeVisible();
  });

  it("has Add Legal Entity in the App header", async () => {
    renderAt("/entities", data);

    await list();
    expect(
      screen.getByRole("link", { name: "Add Legal Entity" }),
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
        name: "Search Legal Entities",
      }),
    ).toHaveValue("509123456");
  });

  it("says when nothing matches, naming the search and filters, and clears them", async () => {
    renderAt("/entities?q=zzz&belongs-to=internal&size=20", data);

    const column = within(await list());
    expect(await column.findByText("No Legal Entities match")).toBeVisible();
    expect(
      column.getByText("You searched for “zzz”, with these filters: Internal."),
    ).toBeVisible();
    expect(screen.queryByText("Choose a Legal Entity")).toBeNull();

    fireEvent.click(
      column.getByRole("button", { name: "Clear search and filters" }),
    );

    await waitFor(() => expect(location()).toBe("/entities?size=20"));
    expect(await shownNames()).toHaveLength(12);
  });

  it("offers Anyone, Internal, then each Account by name, marking Archived ones", async () => {
    await owner
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", cobalt)
      .execute();
    renderAt("/entities", data);

    await list();
    const options = await optionsOf("Belongs to");
    expect(options.map((option) => option.textContent)).toEqual([
      "Anyone",
      "Internal",
      "Acme Construction",
      "Brightside Homes",
      "Cobalt Facilities (Archived)",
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

  it("filters to the Internal ones, and back to Anyone", async () => {
    renderAt("/entities?belongs-to=internal", data);

    expect(await shownNames()).toEqual(["Recipher B.V.", "Recipher Ltd"]);
    expect(chips()).toEqual(["Internal"]);

    await pickBelongsTo("Anyone");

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

  it("falls back to Anyone for a belongs-to it doesn't know", async () => {
    renderAt(`/entities?q=recipher&belongs-to=${newId()}`, data);

    await waitFor(() => expect(location()).toBe("/entities?q=recipher"));
    expect(await shownNames()).toEqual(["Recipher B.V.", "Recipher Ltd"]);
  });

  it("falls back to Anyone for a malformed belongs-to", async () => {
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
    expect(await within(await list()).findByText("1 to 5 of 12")).toBeVisible();
  });

  it("shows the last page for one past the end", async () => {
    renderAt("/entities?page=9&size=5", data);

    expect(
      await within(await list()).findByText("11 to 12 of 12"),
    ).toBeVisible();
    expect(await shownNames()).toEqual(["Recipher B.V.", "Recipher Ltd"]);
  });

  it("pages, Previous and Next keeping the query", async () => {
    renderAt(`/entities?q=a&page=2&size=2&belongs-to=${acme}`, data);

    const pager = within(await list()).getByRole("navigation", {
      name: "Pages",
    });
    expect(within(pager).getByText("3 to 3 of 3")).toBeVisible();
    expect(
      within(pager).getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", `/entities?q=a&size=2&belongs-to=${acme}`);
  });

  it("leaves Archived ones out, and Show Archived lists only them, keeping the query", async () => {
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
    await toggleArchived();

    await waitFor(() =>
      expect(location()).toBe(
        "/entities?q=recipher&belongs-to=internal&archived",
      ),
    );
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Recipher GmbH"]),
    );
    expect(chips()).toEqual(["Internal", "Archived"]);

    await toggleArchived();

    await waitFor(() =>
      expect(location()).toBe("/entities?q=recipher&belongs-to=internal"),
    );
  });

  it("keeps the old rows while a search loads, which open with the new search", async () => {
    let arrive = () => {};
    let waits = false;
    renderAt("/entities?belongs-to=internal", {
      ...data,
      async searchLegalEntities(...asked) {
        if (waits) await new Promise<void>((resolve) => (arrive = resolve));
        return data.searchLegalEntities(...asked);
      },
    });
    expect(await shownNames()).toEqual(["Recipher B.V.", "Recipher Ltd"]);

    waits = true;
    const column = within(await list());
    fireEvent.change(column.getByRole("searchbox"), {
      target: { value: "ltd" },
    });
    fireEvent.submit(column.getByRole("search"));

    expect(await screen.findByText("Loading Legal Entities…")).toBeVisible();
    expect(await shownNames()).toEqual(["Recipher B.V.", "Recipher Ltd"]);
    expect((await rows())[1]).toHaveAttribute(
      "href",
      "/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZA1?q=ltd&belongs-to=internal",
    );

    arrive();
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Recipher Ltd"]),
    );
  });

  it("says when there are no Archived ones", async () => {
    renderAt("/entities?archived", data);

    expect(
      await within(await list()).findByText("No Archived Legal Entities"),
    ).toBeVisible();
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
      name: "Selected Legal Entity",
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
      "Registration number": "None yet",
      "Pay group": "Monthly · paid 5 days after the period ends",
    });
    expect(heading.parentElement).toHaveTextContent(
      /^Harbour Property Group Ltda\.$/,
    );
    const tabs = within(
      within(page).getByRole("navigation", { name: "Legal Entity" }),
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

  it("shows None yet for the Operations team of one from before Operations teams", async () => {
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
    expect(detailsOf(heading)).toMatchObject({ "Operations team": "None yet" });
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

  it("opens an Archived one with Show Archived off, with no row highlighted", async () => {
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
      await screen.findByRole("heading", { name: "Legal Entity not found" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to Legal Entities" }),
    ).toHaveAttribute("href", "/entities?q=x");
  });

  it("is not found for a malformed id", async () => {
    renderAt("/entities/not-an-id", data);

    expect(
      await screen.findByRole("heading", { name: "Legal Entity not found" }),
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
      name: "Selected Legal Entity",
    });
    expect(shownAt(column)).toEqual({ sm: false, md: true, lg: true });
    expect(shownAt(selected)).toEqual({ sm: true, md: true, lg: true });
  });
});

describe("the Sections", () => {
  it("reads Legal Entities · Payroll Providers · Milestones · Schedules · Operations Teams", async () => {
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
      "Operations Teams",
    ]);
    expect(
      within(strip).getByRole("link", { name: "Schedules" }),
    ).toHaveAttribute("href", "/schedules");
  });
});
