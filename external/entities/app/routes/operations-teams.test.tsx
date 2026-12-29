import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import type { TeamKind } from "../lib/operations-teams";
import { expectNoSuggestions } from "../test/no-suggestions";
import { monthlyPayGroup } from "../test/pay-groups";
import { recipherPayroll } from "../test/payroll-providers";
import { location, renderAt, shownAt } from "../test/render";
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

/** Adds an Operations team, a Payroll one by default, returning its id. */
async function add(
  name: string,
  country: "GB" | "IE" = "IE",
  kind: TeamKind = "payroll",
) {
  const added = await data.addOperationsTeam({
    name,
    kind,
    country,
    region: null,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

/** Adds an Archived Operations team, returning its id. */
async function addArchived(name: string, country: "GB" | "IE" = "IE") {
  const id = await add(name, country);
  await data.archiveOperationsTeam(id);
  return id;
}

/** The list column. */
const list = () => screen.findByRole("region", { name: "Operations Teams" });

/** The rows' links, once they show. */
async function rows() {
  return within(
    await within(await list()).findByRole("list", { name: "Operations teams" }),
  ).getAllByRole("link");
}

/** The names the list shows. */
async function shownNames() {
  return (await rows()).map(
    (row) => row.querySelector("[data-name]")!.textContent,
  );
}

/** The Sections' link to Operations Teams, once it shows. */
const section = async () =>
  within(await screen.findByRole("navigation", { name: "Sections" })).getByRole(
    "link",
    { name: "Operations Teams" },
  );

/** The Add form, or a team's Edit. */
const formName = /^(Add an operations team|Edit .+)$/;
const form = () => within(screen.getByRole("form", { name: formName }));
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

/** Has the form submit `kind`, as a forged one would, whatever it offers. */
function submitKind(kind: string) {
  const forged = document.createElement("input");
  forged.type = "hidden";
  forged.name = "kind";
  forged.value = kind;
  screen.getByRole("form", { name: formName }).append(forged);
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

describe("/teams", () => {
  it("lists the open Operations teams by name, each with its flag, name, Team kind and any Region", async () => {
    renderAt("/teams?size=20", data);

    expect(await shownNames()).toEqual([
      "Netherlands Payroll Team",
      "Portugal Payroll Team",
      "Scotland Payroll Team",
      "UK Account Team",
      "UK HR Team",
      "UK Payroll Team",
    ]);
    const [, , scotland, , , uk] = await rows();
    expect(
      await within(scotland!).findByRole("img", { name: "United Kingdom" }),
    ).toBeVisible();
    expect(scotland).toHaveTextContent(
      /Scotland Payroll TeamPayroll · Scotland$/,
    );
    expect(uk).toHaveTextContent(/UK Payroll TeamPayroll$/);
    expect(uk).toHaveAttribute("href", `/teams/${ukPayrollTeam}?size=20`);
  });

  it("asks to select an operations team beside the list", async () => {
    renderAt("/teams", data);

    expect(await screen.findByText("Select an operations team")).toBeVisible();
  });

  it("is the last section, current, keeping its query", async () => {
    renderAt("/teams?q=uk&country=GB&other=x", data);

    const live = await section();
    expect(live).toHaveAttribute("href", "/teams?q=uk&country=GB");
    expect(live).toHaveAttribute("aria-current", "page");
    expect(
      within(screen.getByRole("navigation", { name: "Sections" }))
        .getAllByRole("link")
        .at(-1),
    ).toBe(live);
  });

  it("searches names from the query, ignoring case", async () => {
    renderAt("/teams?q=LAND", data);

    expect(await shownNames()).toEqual([
      "Netherlands Payroll Team",
      "Scotland Payroll Team",
    ]);
    expect(
      within(await list()).getByRole("searchbox", {
        name: "Search operations teams",
      }),
    ).toHaveValue("LAND");
  });

  it("says when nothing matches the search", async () => {
    renderAt("/teams?q=zzz", data);

    expect(
      await within(await list()).findByText(/No operations teams match/),
    ).toBeVisible();
  });

  it("offers each Country with a team by name, and filters to one, keeping the rest of the query and starting at the first page", async () => {
    renderAt("/teams?q=payroll&page=2&size=2", data);

    fireEvent.keyDown(
      within(await list()).getByRole("combobox", { name: "Country" }),
      { key: "Enter" },
    );
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "All countries",
      "Netherlands",
      "Portugal",
      "United Kingdom",
    ]);
    fireEvent.click(options[3]!);

    await waitFor(() =>
      expect(location()).toBe("/teams?q=payroll&country=GB&size=2"),
    );
    await waitFor(async () =>
      expect(await shownNames()).toEqual([
        "Scotland Payroll Team",
        "UK Payroll Team",
      ]),
    );
  });

  it("offers each Team kind, and filters to one, keeping the rest of the query and starting at the first page", async () => {
    await add("Leeds Finance Team", "GB", "finance");
    renderAt("/teams?q=team&country=GB&page=2&size=2", data);

    fireEvent.keyDown(
      within(await list()).getByRole("combobox", { name: "Team kind" }),
      { key: "Enter" },
    );
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "All kinds",
      "Payroll",
      "HR",
      "Finance",
      "Onboarding",
      "Account",
    ]);
    fireEvent.click(options[3]!);

    await waitFor(() =>
      expect(location()).toBe("/teams?q=team&country=GB&kind=finance&size=2"),
    );
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Leeds Finance Team"]),
    );
    expect((await rows())[0]).toHaveTextContent(/Finance$/);
  });

  it("reads a malformed country, kind, page or size as its default", async () => {
    renderAt("/teams?country=XX&kind=legal&page=x&size=y", data);

    expect(await shownNames()).toHaveLength(6);
    expect((await rows())[5]).toHaveAttribute(
      "href",
      `/teams/${ukPayrollTeam}`,
    );
  });

  it("pages, Previous and Next keeping the query and the team selected", async () => {
    renderAt(`/teams/${ukPayrollTeam}?q=payroll&page=2&size=1`, data);

    const pager = within(await list()).getByRole("navigation", {
      name: "Pages",
    });
    expect(within(pager).getByText("Page 2 of 4")).toBeVisible();
    expect(
      within(pager).getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", `/teams/${ukPayrollTeam}?q=payroll&size=1`);
    expect(
      within(pager).getByRole("link", { name: "Next page" }),
    ).toHaveAttribute(
      "href",
      `/teams/${ukPayrollTeam}?q=payroll&page=3&size=1`,
    );
  });

  it("leaves Archived teams out, and Show archived lists only them, keeping the query", async () => {
    await addArchived("Former Payroll Team");
    renderAt("/teams?country=IE", data);

    expect(
      await within(await list()).findByText("No operations teams."),
    ).toBeVisible();
    fireEvent.click(
      within(await list()).getByRole("link", { name: "Show archived" }),
    );

    await waitFor(() => expect(location()).toBe("/teams?country=IE&archived"));
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Former Payroll Team"]),
    );
    expect(
      within(await list()).getByRole("link", { name: "Hide archived" }),
    ).toHaveAttribute("href", "/teams?country=IE");
  });

  it("opens a team beside the list, highlighting its row, keeping the search", async () => {
    renderAt("/teams?country=GB", data);

    fireEvent.click((await rows()).at(-1)!);

    await teamPage("UK Payroll Team");
    expect(location()).toBe(`/teams/${ukPayrollTeam}?country=GB`);
    expect(
      (await rows())
        .filter((row) => row.getAttribute("aria-current") === "page")
        .map((row) => row.textContent),
    ).toEqual([expect.stringContaining("UK Payroll Team")]);
  });

  it("shows the list alone below md, and beside the selection from md", async () => {
    renderAt("/teams", data);

    const column = await list();
    const selected = screen.getByRole("region", {
      name: "Selected operations team",
    });
    expect(shownAt(column)).toEqual({ sm: true, md: true, lg: true });
    expect(shownAt(selected)).toEqual({ sm: false, md: true, lg: true });
  });
});

describe("/settings/operations-teams, the old addresses", () => {
  it.each([
    ["", ""],
    ["/new", "/new"],
    [`/${ukPayrollTeam}`, `/${ukPayrollTeam}`],
    [`/${ukPayrollTeam}/members`, `/${ukPayrollTeam}/members`],
    [`/${ukPayrollTeam}/used-by`, `/${ukPayrollTeam}`],
    [`/${ukPayrollTeam}/used-by?q=uk&other=x`, `/${ukPayrollTeam}?q=uk`],
    [
      `/${ukPayrollTeam}/changes?changes-page=2`,
      `/${ukPayrollTeam}/changes?changes-page=2`,
    ],
  ])("sends …%s to /teams%s", async (from, to) => {
    renderAt(`/settings/operations-teams${from}`, data);

    await list();
    expect(location()).toBe(`/teams${to}`);
  });
});

describe("/settings, which Entities no longer has", () => {
  it.each(["", "/working-weeks", "/changes", "/changes?changes-page=2"])(
    "sends /settings%s to /teams",
    async (from) => {
      renderAt(`/settings${from}`, data);

      await list();
      expect(location()).toBe("/teams");
    },
  );
});

describe("/teams/new", () => {
  /** Opens Add from the App header, once its form shows. */
  async function openAdd(search = "") {
    renderAt(`/teams${search}`, data);
    fireEvent.click(
      await screen.findByRole("link", { name: "Add operations team" }),
    );
    await screen.findByRole("heading", { name: "Add an operations team" });
  }

  it("opens beside the list from the App header, asking for a name, Team kind, Country and Region", async () => {
    await openAdd();

    expect(location()).toBe("/teams/new");
    expect(await shownNames()).toHaveLength(6);
    expect(field("Name")).toHaveValue("");
    expect(form().getByText("Unique across every team")).toBeVisible();
    expect(field("Team kind")).toHaveTextContent("Choose a team kind");
    expect(field("Country")).toHaveTextContent("Choose a country");
    expect(field("Region (optional)")).toBeDisabled();
    expectNoSuggestions(field("Name"));
  });

  it("starts in the list's Country, and keeps its search once added", async () => {
    await openAdd("?country=GB");

    expect(location()).toBe("/teams/new?country=GB");
    expect(field("Country")).toHaveTextContent("United Kingdom");
    type("Name", "Leeds Payroll Team");
    await choose("Team kind", "Payroll");
    save();

    await teamPage("Leeds Payroll Team");
    expect(location()).toMatch(/^\/teams\/[0-9A-Z]{26}\?country=GB$/);
  });

  it("adds a team, opening its page with a toast", async () => {
    await openAdd();

    type("Name", "  Dublin Payroll Team ");
    await choose("Team kind", "Payroll");
    await choose("Country", "Ireland");
    save();

    const page = await teamPage("Dublin Payroll Team");
    expect(within(page).getByText("Payroll")).toBeVisible();
    expect(within(page).getByText("Ireland")).toBeVisible();
    expect(location()).toMatch(/^\/teams\/[0-9A-Z]{26}$/);
    expect(await screen.findByText("Added Dublin Payroll Team")).toBeVisible();
  });

  it("offers only the chosen Country's Regions, and adds one with a Region", async () => {
    await openAdd();

    type("Name", "Cardiff Payroll Team");
    await choose("Team kind", "Payroll");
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

  it("offers only the Team kinds that work, and asks for one before it saves", async () => {
    await openAdd();
    fireEvent.click(field("Team kind"));
    fireEvent.keyDown(field("Team kind"), { key: "Enter" });
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Payroll",
      "Finance",
      "Onboarding",
    ]);
    fireEvent.keyDown(options[0]!, { key: "Escape" });
    type("Name", "Kindless Team");
    await choose("Country", "Ireland");

    save();

    expect(errorFor("Team kind")).toBe("Choose a team kind");
    expect(
      form().getByRole("button", { name: "Save (1 to fix)" }),
    ).toBeVisible();
    expect(location()).toBe("/teams/new");
  });

  it("refuses, on the server, a Team kind the form doesn't offer", async () => {
    await openAdd();
    type("Name", "Sneaky HR Team");
    await choose("Country", "Ireland");
    submitKind("hr");

    saveUnchecked();

    await waitFor(() =>
      expect(errorFor("Team kind")).toBe("Choose a team kind"),
    );
    expect(
      (await data.searchOperationsTeams("Sneaky")).operationsTeams,
    ).toEqual([]);
  });

  it("names the team already called that, ignoring case, whatever its Country", async () => {
    await openAdd();

    type("Name", "uk payroll team");
    await choose("Team kind", "Payroll");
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
    await choose("Team kind", "Payroll");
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
    expect(errorFor("Team kind")).toBe("Choose a team kind");
    expect(errorFor("Country")).toBe("Choose a country");
    expect(location()).toBe("/teams/new");
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])("keeps the form with an error toast when %s", async (_case, server) => {
    renderAt("/teams/new", data, { server });
    await screen.findByRole("heading", { name: "Add an operations team" });
    type("Name", "Dublin Payroll Team");
    await choose("Team kind", "Payroll");
    await choose("Country", "Ireland");

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Dublin Payroll Team: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(field("Name")).toHaveValue("Dublin Payroll Team");
  });

  it("goes back to the list on Cancel, keeping its search", async () => {
    await openAdd("?q=uk");

    fireEvent.click(form().getByRole("link", { name: "Cancel" }));

    expect(await screen.findByText("Select an operations team")).toBeVisible();
    expect(location()).toBe("/teams?q=uk");
  });
});

describe("/teams/:id", () => {
  it("shows the team's name, Team kind, Country and Region above its Used by, Members and Changes tabs, Used by current", async () => {
    renderAt("/teams/01KJ4M8Z2B3W5Q6R7T8V9TM002", data);

    const page = await teamPage("Scotland Payroll Team");
    expect(within(page).getByText("Payroll")).toBeVisible();
    expect(within(page).getByText("Scotland, United Kingdom")).toBeVisible();
    expect(
      within(page).queryByText("This team gives its members no access yet."),
    ).toBeNull();
    const teamTabs = within(
      within(page).getByRole("navigation", { name: "Operations team" }),
    );
    expect(
      teamTabs.getAllByRole("link").map((link) => link.textContent),
    ).toEqual(["Used by", "Members", "Changes"]);
    expect(teamTabs.getByRole("link", { name: "Used by" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.queryByRole("form", { name: formName })).toBeNull();
  });

  it.each([
    ["finance", "Finance"],
    ["onboarding", "Onboarding"],
  ] as const)(
    "says a team of the Team kind %s gives no access yet, opening on Members with no Used by tab",
    async (kind, kindName) => {
      const id = await add(`Cork ${kindName} Team`, "IE", kind);
      renderAt(`/teams/${id}?country=IE`, data);

      const page = await teamPage(`Cork ${kindName} Team`);
      expect(within(page).getByText(kindName)).toBeVisible();
      expect(
        within(page).getByText("This team gives its members no access yet."),
      ).toBeVisible();
      const teamTabs = within(
        within(page).getByRole("navigation", { name: "Operations team" }),
      );
      expect(
        teamTabs.getAllByRole("link").map((link) => link.textContent),
      ).toEqual(["Members", "Changes"]);
      expect(location()).toBe(`/teams/${id}/members?country=IE`);
      expect(teamTabs.getByRole("link", { name: "Members" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(within(page).queryByText(/in Files/)).toBeNull();
    },
  );

  it.each([
    ["hr", "GB-SCT", "Covers workers in Scotland"],
    ["hr", null, "Covers workers in United Kingdom"],
    ["account", "GB-SCT", "Covers accounts in Scotland"],
    ["account", null, "Covers accounts in United Kingdom"],
  ] as const)(
    "says what a team of the Team kind %s in the Region %s covers, with no Used by tab",
    async (kind, region, covers) => {
      const added = await data.addOperationsTeam({
        name: "Covering Team",
        kind,
        country: "GB",
        region,
      });
      if (!added.ok) throw new Error(added.failure);
      renderAt(`/teams/${added.value.id}`, data);

      const page = await teamPage("Covering Team");
      expect(within(page).getByText(covers)).toBeVisible();
      expect(
        within(
          within(page).getByRole("navigation", { name: "Operations team" }),
        )
          .getAllByRole("link")
          .map((link) => link.textContent),
      ).toEqual(["Members", "Changes"]);
    },
  );

  it("says an HR team stops covering workers when it's Archived, before and after", async () => {
    const id = await add("Cork HR Team", "IE", "hr");
    renderAt(`/teams/${id}`, data);
    await teamPage("Cork HR Team");

    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(
      "It covers no workers until it’s restored.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Archive" }));

    expect(
      await screen.findByText("Covers no workers while it’s archived"),
    ).toBeVisible();
    expect(screen.queryByText(/^Covers workers in/)).toBeNull();
  });

  it("keeps the list's search on its tabs, and on the way back", async () => {
    renderAt(`/teams/${ukPayrollTeam}?q=uk&changes-page=2`, data);

    const page = await teamPage("UK Payroll Team");
    expect(
      within(within(page).getByRole("navigation", { name: "Operations team" }))
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(
      ["", "/members", "/changes"].map(
        (tab) => `/teams/${ukPayrollTeam}${tab}?q=uk`,
      ),
    );
    expect(
      within(page).getByRole("link", { name: "All operations teams" }),
    ).toHaveAttribute("href", "/teams?q=uk");
  });

  it("opens an Archived team with Show archived off, with no row highlighted", async () => {
    const id = await addArchived("Former Payroll Team");
    renderAt(`/teams/${id}`, data);

    const page = await teamPage("Former Payroll Team");
    expect(within(page).getByText("Archived")).toBeVisible();
    expect(within(page).queryByRole("link", { name: "Edit" })).toBeNull();
    expect(
      (await rows()).filter((row) => row.hasAttribute("aria-current")),
    ).toEqual([]);
  });

  it.each(["01KJZZZZZZZZZZZZZZZZZZZZZZ", "not-an-id"])(
    "is not found beside the list for the unknown id %s",
    async (id) => {
      renderAt(`/teams/${id}?q=uk`, data);

      expect(
        await screen.findByRole("heading", {
          name: "Operations team not found",
        }),
      ).toBeVisible();
      expect(await shownNames()).toEqual([
        "UK Account Team",
        "UK HR Team",
        "UK Payroll Team",
      ]);
      expect(
        screen.getByRole("link", { name: "All operations teams" }),
      ).toHaveAttribute("href", "/teams?q=uk");
    },
  );

  it("shows itself alone below md, and beside the list from md", async () => {
    renderAt(`/teams/${ukPayrollTeam}`, data);

    await teamPage("UK Payroll Team");
    expect(shownAt(await list())).toEqual({ sm: false, md: true, lg: true });
    expect(
      shownAt(screen.getByRole("region", { name: "Selected operations team" })),
    ).toEqual({ sm: true, md: true, lg: true });
  });
});

describe("/teams/:id/changes", () => {
  it("shows the team's History, newest first, with each Change's Author", async () => {
    const id = await add("Galway Payroll Team");
    await data.editOperationsTeam(id, {
      name: "Galway Payroll Team",
      country: "IE",
      region: "IE-C",
    });
    renderAt(`/teams/${id}/changes`, data);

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

  it("pages its Changes, keeping the list's search", async () => {
    const id = await add("Busy Payroll Team");
    for (let at = 1; at <= 10; at++) {
      await data.editOperationsTeam(id, {
        name: `Busy Payroll Team ${at}`,
        country: "IE",
        region: null,
      });
    }
    renderAt(`/teams/${id}/changes?q=busy`, data);

    const page = await teamPage("Busy Payroll Team 10");
    expect(
      await within(page).findByRole("link", { name: "Next page" }),
    ).toHaveAttribute("href", `/teams/${id}/changes?q=busy&changes-page=2`);
  });

  it("shows a seeded team's Added Change by System", async () => {
    renderAt("/teams/01KJ4M8Z2B3W5Q6R7T8V9TM003/changes", data);

    const page = await teamPage("Netherlands Payroll Team");
    const changes = within(
      await within(page).findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(changes).toHaveLength(1);
    expect(changes[0]).toHaveTextContent(/Added.*System/);
    expect(changes[0]).toHaveTextContent(/Team kind.*Payroll/);
  });
});

describe("/teams/:id/edit", () => {
  /** Opens a team's form at its address, once it shows. */
  async function openEdit(id: string, name: string, search = "") {
    renderAt(`/teams/${id}/edit${search}`, data);
    await screen.findByRole("heading", { level: 2, name: `Edit ${name}` });
  }

  it("opens from the page's Edit, in place of the page, beside the list, its fields filled in", async () => {
    renderAt("/teams/01KJ4M8Z2B3W5Q6R7T8V9TM002?country=GB", data);
    const page = await teamPage("Scotland Payroll Team");

    fireEvent.click(within(page).getByRole("link", { name: "Edit" }));

    await screen.findByRole("heading", {
      level: 2,
      name: "Edit Scotland Payroll Team",
    });
    expect(location()).toBe(
      "/teams/01KJ4M8Z2B3W5Q6R7T8V9TM002/edit?country=GB",
    );
    expect(screen.queryByRole("article")).toBeNull();
    expect(await shownNames()).toHaveLength(4);
    expect(field("Name")).toHaveValue("Scotland Payroll Team");
    expect(field("Country")).toHaveTextContent("United Kingdom");
    expect(field("Nation (optional)")).toHaveTextContent("Scotland");
  });

  it("shows its Team kind read-only", async () => {
    const id = await add("Tralee Finance Team", "IE", "finance");
    await openEdit(id, "Tralee Finance Team");

    expect(field("Team kind")).toHaveValue("Finance");
    expect(field("Team kind")).toHaveAttribute("readonly");
    expect(form().getByText("A team’s kind never changes")).toBeVisible();
    type("Name", "Kerry Finance Team");
    save();

    await teamPage("Kerry Finance Team");
    expect(await data.findOperationsTeam(id)).toMatchObject({
      name: "Kerry Finance Team",
      kind: "finance",
    });
  });

  it("refuses, on the server, another Team kind", async () => {
    await openEdit(ukPayrollTeam, "UK Payroll Team");
    type("Name", "UK Finance Team");
    submitKind("finance");

    save();

    await waitFor(() =>
      expect(errorFor("Team kind")).toBe("A team’s kind never changes"),
    );
    expect(await data.findOperationsTeam(ukPayrollTeam)).toMatchObject({
      name: "UK Payroll Team",
      kind: "payroll",
    });
  });

  it("saves, going to the team's page with a toast, keeping the list's search", async () => {
    await openEdit(ukPayrollTeam, "UK Payroll Team", "?country=GB");

    type("Name", "UK Payroll Team North");
    await pick("Nation (optional)", "England");
    save();

    await teamPage("UK Payroll Team North");
    expect(
      await screen.findByText("Saved UK Payroll Team North"),
    ).toBeVisible();
    expect(location()).toBe(`/teams/${ukPayrollTeam}?country=GB`);
    expect(await data.findOperationsTeam(ukPayrollTeam)).toMatchObject({
      name: "UK Payroll Team North",
      country: "GB",
      region: "GB-ENG",
    });
  });

  it("goes back to the team's page on Cancel, saving nothing, keeping the list's search", async () => {
    await openEdit(ukPayrollTeam, "UK Payroll Team", "?q=uk");
    type("Name", "Not this");

    fireEvent.click(form().getByRole("link", { name: "Cancel" }));

    await teamPage("UK Payroll Team");
    expect(location()).toBe(`/teams/${ukPayrollTeam}?q=uk`);
  });

  it("refuses another team's name, ignoring case", async () => {
    await openEdit(ukPayrollTeam, "UK Payroll Team");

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

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])("keeps the form with an error toast when %s", async (_case, server) => {
    renderAt(`/teams/${ukPayrollTeam}/edit`, data, { server });
    await screen.findByRole("heading", { name: "Edit UK Payroll Team" });
    type("Name", "UK Payroll Team West");

    save();

    expect(
      await screen.findByText(
        "Couldn’t save UK Payroll Team West: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(field("Name")).toHaveValue("UK Payroll Team West");
  });

  it.each(["01KJZZZZZZZZZZZZZZZZZZZZZZ", "not-an-id"])(
    "is not found beside the list for the unknown id %s",
    async (id) => {
      renderAt(`/teams/${id}/edit`, data);

      expect(
        await screen.findByRole("heading", {
          name: "Operations team not found",
        }),
      ).toBeVisible();
      expect(await shownNames()).toHaveLength(6);
    },
  );
});

describe("/teams/:id/edit for an Archived team", () => {
  it("shows the team's page instead, keeping the list's search", async () => {
    const id = await addArchived("Closed Payroll Team");
    renderAt(`/teams/${id}/edit?q=closed&archived`, data);

    const page = await teamPage("Closed Payroll Team");
    expect(location()).toBe(`/teams/${id}?q=closed&archived`);
    expect(within(page).queryByRole("link", { name: "Edit" })).toBeNull();
  });

  it("goes to its page with an error toast if it was Archived since the form opened, saving nothing", async () => {
    const id = await add("Closing Payroll Team");
    renderAt(`/teams/${id}/edit?q=closing`, data);
    await screen.findByRole("heading", { name: "Edit Closing Payroll Team" });
    type("Name", "Closing Payroll Team Two");
    await data.archiveOperationsTeam(id);

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Closing Payroll Team: it was archived by someone else",
      ),
    ).toBeVisible();
    await teamPage("Closing Payroll Team");
    expect(location()).toBe(`/teams/${id}?q=closing`);
    expect(await data.findOperationsTeam(id)).toMatchObject({
      name: "Closing Payroll Team",
    });
  });
});

describe("/teams/:id/edit's warning on a new Country or Region", () => {
  /** The form's warning, if it shows. */
  const warning = () =>
    screen.queryByText(/operates \d+ legal entit(y|ies), whose/);

  it("says how many Legal Entities it operates once its Country changes, and still saves", async () => {
    const id = await add("Moving Payroll Team");
    await addLegalEntity("Umzug Eins GmbH", id);
    await addLegalEntity("Umzug Zwei GmbH", id);
    renderAt(`/teams/${id}/edit`, data);
    await screen.findByRole("heading", { name: "Edit Moving Payroll Team" });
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
    renderAt(`/teams/${ukPayrollTeam}/edit`, data);
    await screen.findByRole("heading", { name: "Edit UK Payroll Team" });

    await pick("Nation (optional)", "Wales");

    expect(warning()).toHaveTextContent(
      "UK Payroll Team operates 8 legal entities",
    );
  });

  it("says nothing for a team that operates none", async () => {
    const id = await add("Idle Payroll Team");
    renderAt(`/teams/${id}/edit`, data);
    await screen.findByRole("heading", { name: "Edit Idle Payroll Team" });

    await choose("Country", "Germany");

    expect(warning()).toBeNull();
  });

  it("says nothing for a new name alone", async () => {
    renderAt(`/teams/${ukPayrollTeam}/edit`, data);
    await screen.findByRole("heading", { name: "Edit UK Payroll Team" });

    type("Name", "UK Payroll Team South");

    expect(warning()).toBeNull();
  });
});

describe("/teams/:id's Used by", () => {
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
    renderAt(`/teams/${id}`, data);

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
    renderAt(`/teams/${id}`, data);

    expect(
      await screen.findByText(
        "This operations team operates no legal entity yet.",
      ),
    ).toBeVisible();
  });
});

describe("/teams/:id's Archive", () => {
  /** The team's header, once its page shows. */
  async function header(name: string) {
    return within((await teamPage(name)).querySelector("header")!);
  }

  it("Archives a team that operates none, with a toast, badging it Archived", async () => {
    const id = await add("Spare Payroll Team");
    renderAt(`/teams/${id}?q=payroll`, data);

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
    expect(location()).toBe(`/teams/${id}?q=payroll`);
    expect(
      (await header("Spare Payroll Team")).queryByRole("button", {
        name: "Archive",
      }),
    ).toBeNull();
  });

  it("can't be Archived while it operates a Legal Entity, saying how many", async () => {
    renderAt(`/teams/${ukPayrollTeam}`, data);

    const archive = (await header("UK Payroll Team")).getByRole("button", {
      name: "Archive",
    });
    expect(archive).toBeDisabled();
    expect(archive).toHaveAccessibleDescription("It operates 8 legal entities");
  });

  it("is refused, with the count, when it's come to operate one since the page opened", async () => {
    const id = await add("Taken Payroll Team");
    renderAt(`/teams/${id}`, data);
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

describe("/teams/:id's Restore", () => {
  /** The team's header, once its page shows. */
  async function header(name: string) {
    return within((await teamPage(name)).querySelector("header")!);
  }

  it("is all an Archived team offers", async () => {
    const id = await addArchived("Dormant Payroll Team");
    renderAt(`/teams/${id}`, data);
    const archived = await header("Dormant Payroll Team");
    expect(archived.getByRole("button", { name: "Restore" })).toBeVisible();
    expect(archived.queryByRole("button", { name: "Archive" })).toBeNull();
    expect(archived.queryByRole("link", { name: "Edit" })).toBeNull();
  });

  it("isn't offered for an open team", async () => {
    renderAt(`/teams/${ukPayrollTeam}`, data);
    expect(
      (await header("UK Payroll Team")).queryByRole("button", {
        name: "Restore",
      }),
    ).toBeNull();
  });

  it("restores the team without asking, back into the list, with a toast, and its Changes say so", async () => {
    const id = await addArchived("Revived Payroll Team");
    renderAt(`/teams/${id}?q=payroll`, data);

    fireEvent.click(
      (await header("Revived Payroll Team")).getByRole("button", {
        name: "Restore",
      }),
    );

    expect(
      await screen.findByText("Restored Revived Payroll Team"),
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    const restored = await header("Revived Payroll Team");
    expect(
      await restored.findByRole("button", { name: "Archive" }),
    ).toBeVisible();
    expect(restored.queryByText("Archived")).toBeNull();
    expect(location()).toBe(`/teams/${id}?q=payroll`);
    await waitFor(async () =>
      expect(await shownNames()).toContain("Revived Payroll Team"),
    );

    fireEvent.click(
      within(screen.getByRole("article")).getByRole("link", {
        name: "Changes",
      }),
    );
    const [change] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(change).toHaveTextContent(/^Restored\s*Alice/);
  });

  it("keeps the page as it was when the server fails, with an error toast", async () => {
    const id = await addArchived("Stuck Payroll Team");
    renderAt(`/teams/${id}`, data, { server: serverError });

    fireEvent.click(
      (await header("Stuck Payroll Team")).getByRole("button", {
        name: "Restore",
      }),
    );

    expect(
      await screen.findByText(
        "Couldn’t restore Stuck Payroll Team: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(
      (await header("Stuck Payroll Team")).getByText("Archived"),
    ).toBeVisible();
  });
});
