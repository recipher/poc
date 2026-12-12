import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { expectNoSuggestions } from "../test/no-suggestions";
import { location, renderAt } from "../test/render";
import { networkFailure, serverError } from "../test/server-action";
import { expectNoToast } from "../test/toasts";

// The tests add and edit Operations teams, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** The seeded UK Payroll Team, in GB with no Region. */
const ukPayrollTeam = "01KJ4M8Z2B3W5Q6R7T8V9TM001";

/** Leaves only the seeded Operations teams, as seeded. */
afterEach(async () => {
  await owner
    .deleteFrom("operationsTeams")
    .where("id", "not like", "01KJ4M8Z2B3W5Q6R7T8V9TM%")
    .execute();
  await owner
    .updateTable("operationsTeams")
    .set({ name: "UK Payroll Team", country: "GB", region: null })
    .where("id", "=", ukPayrollTeam)
    .execute();
});

/** Adds an Operations team, returning its id. */
async function add(name: string, country: "GB" | "IE" = "IE") {
  const added = await data.addOperationsTeam({ name, country, region: null });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

const tabs = () => within(screen.getByRole("navigation", { name: "Settings" }));

/** The Operations teams table, once it shows. */
const table = () => screen.findByRole("table", { name: "Operations teams" });

/** The table's body rows, each as its cells' text. */
async function rows() {
  return within(await table())
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    );
}

const form = () =>
  within(screen.getByRole("form", { name: /operations team/i }));
const field = (label: string) => form().getByLabelText(label);

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

/** Picks `option` from the select labelled `label`. */
async function choose(label: string, option: string) {
  fireEvent.click(field(label));
  fireEvent.keyDown(field(label), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

/** Picks `option` from the searchable pick labelled `label`. */
async function pick(label: string, option: string) {
  fireEvent.click(field(label));
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

const save = () =>
  fireEvent.click(form().getByRole("button", { name: /^Save/ }));

/** Saves as a browser that doesn't check the form would. */
function saveUnchecked() {
  form().getByRole("button", { name: /^Save/ }).closest("form")!.noValidate =
    true;
  save();
}

/** The error shown for, and describing, the field labelled `label`. */
function errorFor(label: string) {
  const control = field(label);
  expect(control).toHaveAttribute("aria-invalid", "true");
  return document.getElementById(control.getAttribute("aria-describedby")!)
    ?.textContent;
}

/** The team's page, once it shows, with its name as its heading. */
async function teamPage(name: string) {
  const page = await screen.findByRole("article");
  await within(page).findByRole("heading", { level: 2, name });
  return page;
}

describe("/settings", () => {
  it("opens on the Operations teams tab, first, before Working weeks and Changes", async () => {
    renderAt("/settings", data);

    await table();
    expect(
      tabs()
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Operations teams", "Working weeks", "Changes"]);
    expect(
      tabs().getByRole("link", { name: "Operations teams" }),
    ).toHaveAttribute("aria-current", "page");
    expect(tabs().getByRole("link", { name: "Working weeks" })).toHaveAttribute(
      "href",
      "/settings/working-weeks",
    );
  });

  it("lists each team's name, Country and Region, by name", async () => {
    renderAt("/settings", data);

    expect(await rows()).toEqual([
      ["Netherlands Payroll Team", "Netherlands", ""],
      ["Portugal Payroll Team", "Portugal", ""],
      ["Scotland Payroll Team", "United Kingdom", "Scotland"],
      ["UK Payroll Team", "United Kingdom", ""],
    ]);
    expect(
      within(await table())
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Name", "Country", "Region"]);
  });

  it("links each team to its page", async () => {
    renderAt("/settings", data);

    fireEvent.click(
      within(await table()).getByRole("link", { name: "UK Payroll Team" }),
    );

    await teamPage("UK Payroll Team");
    expect(location()).toBe(`/settings/operations-teams/${ukPayrollTeam}`);
  });
});

describe("/settings/operations-teams/new", () => {
  /** Opens Add from the list, once its form shows. */
  async function openAdd() {
    renderAt("/settings", data);
    fireEvent.click(await screen.findByRole("link", { name: "Add" }));
    await screen.findByRole("heading", { name: "Add an operations team" });
  }

  it("opens from the list's Add, under the Operations teams tab, asking for a name, Country and Region", async () => {
    await openAdd();

    expect(location()).toBe("/settings/operations-teams/new");
    expect(
      tabs().getByRole("link", { name: "Operations teams" }),
    ).toHaveAttribute("aria-current", "page");
    expect(field("Name")).toHaveValue("");
    expect(form().getByText("Unique across every team")).toBeVisible();
    expect(field("Country")).toHaveTextContent("Choose a country");
    expect(field("Region (optional)")).toBeDisabled();
    expectNoSuggestions(field("Name"));
  });

  it("adds a team, opening its page with a toast", async () => {
    await openAdd();

    type("Name", "  Dublin Payroll Team ");
    await choose("Country", "Ireland");
    save();

    const page = await teamPage("Dublin Payroll Team");
    // In its header, and its Details' Country.
    expect(within(page).getAllByText("Ireland")).toHaveLength(2);
    expect(location()).toMatch(/^\/settings\/operations-teams\/[0-9A-Z]{26}$/);
    expect(await screen.findByText("Added Dublin Payroll Team")).toBeVisible();
  });

  it("offers only the chosen Country's Regions, and adds one with a Region", async () => {
    await openAdd();

    type("Name", "Cardiff Payroll Team");
    await choose("Country", "United Kingdom");
    fireEvent.click(field("Nation (optional)"));
    expect(
      (await screen.findAllByRole("option")).map(
        (option) => option.textContent,
      ),
    ).toEqual(
      expect.arrayContaining([
        "England",
        "Northern Ireland",
        "Scotland",
        "Wales",
      ]),
    );
    expect(screen.queryByRole("option", { name: "Bavaria" })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: "Wales" }));
    save();

    const page = await teamPage("Cardiff Payroll Team");
    expect(within(page).getByText("Wales, United Kingdom")).toBeVisible();
  });

  it("names the team already called that, ignoring case, whatever its Country", async () => {
    await openAdd();

    type("Name", "uk payroll team");
    await choose("Country", "Ireland");
    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        "There's already an operations team called UK Payroll Team",
      ),
    );
    expect(field("Name")).toHaveValue("uk payroll team");
    await expectNoToast();
  });

  it("says when the team already called that is Archived", async () => {
    await owner
      .insertInto("operationsTeams")
      .values({
        id: newId(),
        name: "Defunct Team",
        country: "DE",
        archived: true,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await openAdd();

    type("Name", "defunct team");
    await choose("Country", "Ireland");
    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        "There's already an operations team called Defunct Team (archived)",
      ),
    );
  });

  it("shows the server's errors when the browser doesn't check", async () => {
    await openAdd();

    type("Name", "x".repeat(101));
    saveUnchecked();

    await waitFor(() =>
      expect(errorFor("Name")).toBe("Keep the name to 100 characters or fewer"),
    );
    expect(errorFor("Country")).toBe("Choose a country");
    expect(location()).toBe("/settings/operations-teams/new");
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])("keeps the form with an error toast when %s", async (_case, server) => {
    renderAt("/settings/operations-teams/new", data, { server });
    await screen.findByRole("heading", { name: "Add an operations team" });
    type("Name", "Dublin Payroll Team");
    await choose("Country", "Ireland");

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Dublin Payroll Team: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(field("Name")).toHaveValue("Dublin Payroll Team");
  });

  it("goes back to the list on Cancel", async () => {
    await openAdd();

    fireEvent.click(form().getByRole("link", { name: "Cancel" }));

    await table();
    expect(location()).toBe("/settings");
  });
});

describe("/settings/operations-teams/:id", () => {
  it("shows the team's name, Country and Region above its Details and Changes tabs, Details current, its fields filled in", async () => {
    renderAt("/settings/operations-teams/01KJ4M8Z2B3W5Q6R7T8V9TM002", data);

    const page = await teamPage("Scotland Payroll Team");
    expect(within(page).getByText("Scotland, United Kingdom")).toBeVisible();
    const teamTabs = within(
      within(page).getByRole("navigation", { name: "Operations team" }),
    );
    expect(
      teamTabs.getAllByRole("link").map((link) => link.textContent),
    ).toEqual(["Details", "Changes"]);
    expect(teamTabs.getByRole("link", { name: "Details" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      tabs().getByRole("link", { name: "Operations teams" }),
    ).toHaveAttribute("aria-current", "page");
    expect(field("Name")).toHaveValue("Scotland Payroll Team");
    expect(field("Country")).toHaveTextContent("United Kingdom");
    expect(field("Nation (optional)")).toHaveTextContent("Scotland");
  });

  it("saves an edit, with a toast, staying on the team's page", async () => {
    renderAt(`/settings/operations-teams/${ukPayrollTeam}`, data);
    await teamPage("UK Payroll Team");

    type("Name", "UK Payroll Team North");
    await pick("Nation (optional)", "England");
    save();

    await teamPage("UK Payroll Team North");
    expect(
      await screen.findByText("Saved UK Payroll Team North"),
    ).toBeVisible();
    expect(location()).toBe(`/settings/operations-teams/${ukPayrollTeam}`);
    expect(await data.findOperationsTeam(ukPayrollTeam)).toMatchObject({
      name: "UK Payroll Team North",
      country: "GB",
      region: "GB-ENG",
    });
  });

  it("refuses another team's name, ignoring case", async () => {
    renderAt(`/settings/operations-teams/${ukPayrollTeam}`, data);
    await teamPage("UK Payroll Team");

    type("Name", "scotland payroll team");
    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        "There's already an operations team called Scotland Payroll Team",
      ),
    );
    expect(await data.findOperationsTeam(ukPayrollTeam)).toMatchObject({
      name: "UK Payroll Team",
    });
  });

  it("is not found for an unknown id", async () => {
    renderAt("/settings/operations-teams/01KJZZZZZZZZZZZZZZZZZZZZZZ", data);

    expect(
      await screen.findByRole("heading", { name: "Operations team not found" }),
    ).toBeVisible();
  });
});

describe("/settings/operations-teams/:id/changes", () => {
  it("shows the team's History, newest first, with each Change's Author", async () => {
    const id = await add("Galway Payroll Team");
    await data.editOperationsTeam(id, {
      name: "Galway Payroll Team",
      country: "IE",
      region: "IE-C",
    });
    renderAt(`/settings/operations-teams/${id}/changes`, data);

    const page = await teamPage("Galway Payroll Team");
    const changes = within(
      await within(page).findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(changes).toHaveLength(2);
    for (const change of changes) {
      expect(change.querySelector("time")).not.toBeNull();
    }
    expect(changes[0]).toHaveTextContent(/Edited.*Alice/);
    expect(changes[0]).toHaveTextContent("Connacht");
    expect(changes[1]).toHaveTextContent(/Added.*Alice/);
    expect(
      within(
        within(page).getByRole("navigation", { name: "Operations team" }),
      ).getByRole("link", { name: "Changes" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("shows a seeded team's Added Change by System", async () => {
    renderAt(
      "/settings/operations-teams/01KJ4M8Z2B3W5Q6R7T8V9TM003/changes",
      data,
    );

    const page = await teamPage("Netherlands Payroll Team");
    const changes = within(
      await within(page).findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(changes).toHaveLength(1);
    expect(changes[0]).toHaveTextContent(/Added.*System/);
  });
});
