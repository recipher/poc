import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { expectNoSuggestions } from "../test/no-suggestions";
import { monthlyPayGroup } from "../test/pay-groups";
import { recipherPayroll } from "../test/payroll-providers";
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

/**
 * Leaves only the seeded Operations teams, as seeded, and the Legal
 * Entities the cases add with none.
 */
afterEach(async () => {
  await owner
    .updateTable("legalEntities")
    .set({ operationsTeamId: null })
    .where("operationsTeamId", "not like", "01KJ4M8Z2B3W5Q6R7T8V9TM%")
    .execute();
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

/** Adds an Internal Legal Entity in DE operated by `team`, giving its id. */
async function addLegalEntity(legalName: string, team: string) {
  const added = await data.addLegalEntity({
    belongsTo: "internal",
    legalName,
    country: "DE",
    region: null,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    operationsTeamId: team,
    firstPayGroup: monthlyPayGroup,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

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

  it("badges an Archived team", async () => {
    const id = await add("Former Payroll Team");
    await data.archiveOperationsTeam(id);
    renderAt("/settings", data);

    expect(await rows()).toContainEqual([
      "Former Payroll TeamArchived",
      "Ireland",
      "",
    ]);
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
        "There’s already an operations team called UK Payroll Team",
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
        "There’s already an operations team called Defunct Team (archived)",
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
  it("shows the team's name, Country and Region above its Details, Members, Used by and Changes tabs, Details current, its fields filled in", async () => {
    renderAt("/settings/operations-teams/01KJ4M8Z2B3W5Q6R7T8V9TM002", data);

    const page = await teamPage("Scotland Payroll Team");
    expect(within(page).getByText("Scotland, United Kingdom")).toBeVisible();
    const teamTabs = within(
      within(page).getByRole("navigation", { name: "Operations team" }),
    );
    expect(
      teamTabs.getAllByRole("link").map((link) => link.textContent),
    ).toEqual(["Details", "Members", "Used by", "Changes"]);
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
        "There’s already an operations team called Scotland Payroll Team",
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

describe("/settings/operations-teams/:id's warning on a new Country or Region", () => {
  /** The warning on the team's Details, if it shows. */
  const warning = () =>
    screen.queryByText(/operates \d+ legal entit(y|ies), whose/);

  it("says how many Legal Entities it operates once its Country changes, and still saves", async () => {
    const id = await add("Moving Payroll Team");
    await addLegalEntity("Umzug Eins GmbH", id);
    await addLegalEntity("Umzug Zwei GmbH", id);
    renderAt(`/settings/operations-teams/${id}`, data);
    await teamPage("Moving Payroll Team");
    expect(warning()).toBeNull();

    await choose("Country", "Germany");

    expect(warning()).toHaveTextContent(
      "Moving Payroll Team operates 2 legal entities",
    );
    save();
    expect(await screen.findByText("Saved Moving Payroll Team")).toBeVisible();
    expect(await data.findOperationsTeam(id)).toMatchObject({ country: "DE" });
  });

  it("says so once only its Region changes", async () => {
    renderAt(`/settings/operations-teams/${ukPayrollTeam}`, data);
    await teamPage("UK Payroll Team");

    await pick("Nation (optional)", "Wales");

    expect(warning()).toHaveTextContent(
      "UK Payroll Team operates 8 legal entities",
    );
  });

  it("says nothing for a team that operates none", async () => {
    const id = await add("Idle Payroll Team");
    renderAt(`/settings/operations-teams/${id}`, data);
    await teamPage("Idle Payroll Team");

    await choose("Country", "Germany");

    expect(warning()).toBeNull();
  });

  it("says nothing for a new name alone", async () => {
    renderAt(`/settings/operations-teams/${ukPayrollTeam}`, data);
    await teamPage("UK Payroll Team");

    type("Name", "UK Payroll Team South");

    expect(warning()).toBeNull();
  });
});

describe("/settings/operations-teams/:id/used-by", () => {
  /** The team's Used by list's rows, as their text, once they show. */
  async function usedBy() {
    return within(await screen.findByRole("list", { name: "Legal entities" }))
      .getAllByRole("listitem")
      .map((row) => row.textContent);
  }

  it("lists the Legal Entities it operates now, Archived ones badged, each linking to its page", async () => {
    const id = await add("Busy Payroll Team");
    const beta = await addLegalEntity("Beta Betrieb GmbH", id);
    const alpha = await addLegalEntity("Alpha Betrieb GmbH", id);
    await data.archiveLegalEntity(beta);
    renderAt(`/settings/operations-teams/${id}/used-by`, data);

    await teamPage("Busy Payroll Team");
    expect(await usedBy()).toEqual([
      "Alpha Betrieb GmbH",
      "Beta Betrieb GmbHArchived",
    ]);
    expect(
      screen.getByRole("link", { name: "Alpha Betrieb GmbH" }),
    ).toHaveAttribute("href", `/entities/${alpha}`);
    expect(
      within(
        screen.getByRole("navigation", { name: "Operations team" }),
      ).getByRole("link", { name: "Used by" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("says when it operates none", async () => {
    const id = await add("Quiet Payroll Team");
    renderAt(`/settings/operations-teams/${id}/used-by`, data);

    expect(
      await screen.findByText(
        "This operations team operates no legal entity yet.",
      ),
    ).toBeVisible();
  });
});

describe("/settings/operations-teams/:id's Archive", () => {
  /** The team's header, once its page shows. */
  async function header(name: string) {
    return within((await teamPage(name)).querySelector("header")!);
  }

  it("Archives a team that operates none, with a toast, badging it Archived", async () => {
    const id = await add("Spare Payroll Team");
    renderAt(`/settings/operations-teams/${id}`, data);

    fireEvent.click(
      (await header("Spare Payroll Team")).getByRole("button", {
        name: "Archive",
      }),
    );
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Archive",
      }),
    );

    expect(
      await screen.findByText("Archived Spare Payroll Team"),
    ).toBeVisible();
    expect(
      await (await header("Spare Payroll Team")).findByText("Archived"),
    ).toBeVisible();
    expect(await data.findOperationsTeam(id)).toMatchObject({ archived: true });
    expect(location()).toBe(`/settings/operations-teams/${id}`);
    expect(
      (await header("Spare Payroll Team")).queryByRole("button", {
        name: "Archive",
      }),
    ).toBeNull();
  });

  it("can't be Archived while it operates a Legal Entity, saying how many", async () => {
    renderAt(`/settings/operations-teams/${ukPayrollTeam}`, data);

    const archive = (await header("UK Payroll Team")).getByRole("button", {
      name: "Archive",
    });
    expect(archive).toBeDisabled();
    expect(archive).toHaveAccessibleDescription("It operates 8 legal entities");
  });

  it("is refused, with the count, when it's come to operate one since the page opened", async () => {
    const id = await add("Taken Payroll Team");
    renderAt(`/settings/operations-teams/${id}`, data);
    fireEvent.click(
      (await header("Taken Payroll Team")).getByRole("button", {
        name: "Archive",
      }),
    );
    await addLegalEntity("Mittendrin GmbH", id);

    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Archive",
      }),
    );

    expect(
      await screen.findByText(
        "Couldn’t archive Taken Payroll Team: it operates 1 legal entity",
      ),
    ).toBeVisible();
    expect(await data.findOperationsTeam(id)).toMatchObject({
      archived: false,
    });
  });
});
