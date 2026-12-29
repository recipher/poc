import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import type { TeamKind } from "../lib/operations-teams";
import { expectNoSuggestions } from "../test/no-suggestions";
import { monthlyPayGroup } from "../test/pay-groups";
import { location, renderAt } from "../test/render";
import { networkFailure } from "../test/server-action";
import { ukPayrollTeam } from "../test/operations-teams.ts";

// The tests edit and Archive Legal Entities, so they get their own database.
// Each case edits a different seeded one.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

const recipherLtd = "01KJ4M8Z2B3W5Q6R7T8V9XYZA1";
const recipherBv = "01KJ4M8Z2B3W5Q6R7T8V9XYZA2";
const acmeLtd = "01KJNQKN5K5CZ3Z8HHS8STQ9GN";
const acmeIreland = "01KJ8S8JD20R3NM8C9GS2AZFK5";
const brightside = "01KJK1WYRTYSDK9DYGNKH26GH0";
const dunmore = "01KJWTZN4WHJ1FT5QZZJDNVH6B";
const evergreen = "01KJ8CRWFYGFEB5AXEY9XCAXXQ";
const fairway = "01KJZ74HDG3FS1H67W3ZZNPS5T";
const granite = "01KJJ2W4J6ZR13VRCP9099CPXD";

/** Archives the Legal Entity with `id`, as Archive will. */
const archive = (id: string) =>
  owner
    .updateTable("legalEntities")
    .set({ archived: true })
    .where("id", "=", id)
    .execute();

const form = () =>
  within(screen.getByRole("region", { name: "Selected legal entity" }));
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

/** The error shown for, and describing, the field labelled `label`. */
function errorFor(label: string) {
  const control = field(label);
  expect(control).toHaveAttribute("aria-invalid", "true");
  return document.getElementById(control.getAttribute("aria-describedby")!)
    ?.textContent;
}

/** Opens Edit at `url`, once its form titled `title` shows. */
async function openEdit(url: string, title: string) {
  renderAt(url, data);
  await screen.findByRole("heading", { name: title });
}

/** A Change's fields, by label. */
function fieldsOf(change: HTMLElement) {
  const fields = change.querySelector('dl[aria-label="Fields"]')!;
  return Object.fromEntries(
    [...fields.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling!.textContent,
    ]),
  );
}

describe("/entities/:id/edit", () => {
  it("opens from the Legal Entity's Edit, keeping the list's search", async () => {
    renderAt(`/entities/${recipherLtd}?q=recipher`, data);

    const edit = await screen.findByRole("link", { name: "Edit" });
    expect(edit).toHaveAttribute(
      "href",
      `/entities/${recipherLtd}/edit?q=recipher`,
    );
    fireEvent.click(edit);

    expect(
      await screen.findByRole("heading", { name: "Edit Recipher Ltd" }),
    ).toBeVisible();
    expect(location()).toBe(`/entities/${recipherLtd}/edit?q=recipher`);
  });

  it("fills in the form, Belongs to read-only, as it never moves", async () => {
    await openEdit(`/entities/${acmeLtd}/edit`, "Edit Acme Construction Ltd");

    expect(field("Belongs to")).toHaveValue("Acme Construction");
    expect(field("Belongs to")).toHaveAttribute("readonly");
    expect(form().getByText("A legal entity never moves")).toBeVisible();
    expect(form().queryByRole("combobox", { name: "Belongs to" })).toBeNull();
    expect(field("Legal name")).toHaveValue("Acme Construction Ltd");
    expect(field("Country")).toHaveTextContent("United Kingdom");
    expect(field("Registration number (optional)")).toHaveValue("04567812");
  });

  it.each(["Legal name", "Registration number (optional)"])(
    "offers no browser suggestions on %s",
    async (label) => {
      await openEdit(`/entities/${acmeLtd}/edit`, "Edit Acme Construction Ltd");

      expectNoSuggestions(field(label));
    },
  );

  it("shows an Internal one's Belongs to as Internal", async () => {
    await openEdit(`/entities/${recipherBv}/edit`, "Edit Recipher B.V.");

    expect(field("Belongs to")).toHaveValue("Internal");
  });

  it("saves, opening it with a toast and keeping the search, and its Changes tab shows what changed", async () => {
    await openEdit(
      `/entities/${acmeIreland}/edit?q=acme`,
      "Edit Acme Construction Ireland Ltd",
    );

    type("Legal name", " Acme Construction Éire Ltd ");
    await choose("Country", "France");
    type("Registration number (optional)", "  ");
    save();

    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Acme Construction Éire Ltd",
      }),
    ).toBeVisible();
    expect(location()).toBe(`/entities/${acmeIreland}?q=acme`);
    expect(
      await screen.findByText("Saved Acme Construction Éire Ltd"),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("link", { name: "Changes" }));
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(/^Edited\s*Alice/);
    expect(fieldsOf(edited!)).toEqual({
      "Legal name":
        "Acme Construction Ireland Ltd → Acme Construction Éire Ltd",
      Country: "Ireland → France",
      "Registration number": "654321 → None",
    });
    // Each Country with its flag.
    expect(
      edited!.querySelectorAll('[data-slot="country-with-flag"]'),
    ).toHaveLength(2);
  });

  it("asks for a Region in the Country's word, clearing it for a new Country", async () => {
    await openEdit(`/entities/${acmeLtd}/edit`, "Edit Acme Construction Ltd");

    expect(field("Nation (optional)")).toHaveTextContent(/^No nation$/);
    await pick("Nation (optional)", "Scotland");
    expect(field("Nation (optional)")).toHaveTextContent(/^Scotland$/);

    await choose("Country", "Germany");
    expect(field("State (optional)")).toHaveTextContent(/^No state$/);
  });

  it("saves a Region, showing it with the Country in the header, and in its Changes", async () => {
    await openEdit(
      `/entities/${dunmore}/edit`,
      "Edit Dunmore Estates (Pty) Ltd",
    );

    await pick("Province (optional)", "Western Cape");
    save();

    const page = await screen.findByRole("article");
    await within(page).findByRole("heading", {
      level: 2,
      name: "Dunmore Estates (Pty) Ltd",
    });
    expect(within(page).getByText("Western Cape, South Africa")).toBeVisible();
    fireEvent.click(screen.getByRole("link", { name: "Changes" }));
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(fieldsOf(edited!)).toEqual({ Region: "— → Western Cape" });
  });

  it("checks each field as Add does, counting what's left to fix on Save", async () => {
    await openEdit(
      `/entities/${brightside}/edit`,
      "Edit Brightside Homes, Inc.",
    );

    type("Legal name", "  ");
    type("Registration number (optional)", "1".repeat(51));
    save();

    expect(
      form().getByRole("button", { name: "Save (2 to fix)" }),
    ).toBeVisible();
    expect(errorFor("Legal name")).toBe("Enter a legal name");
    expect(errorFor("Registration number (optional)")).toBe(
      "Keep the registration number to 50 characters or fewer",
    );
    expect(location()).toBe(`/entities/${brightside}/edit`);
  });

  it("names the holder of a registration number already held in the Country", async () => {
    await openEdit(`/entities/${granite}/edit`, "Edit Granite & Co Pty Ltd");

    await choose("Country", "Netherlands");
    type("Registration number (optional)", "8123 4567");
    save();

    await waitFor(() =>
      expect(errorFor("Registration number (optional)")).toBe(
        "Recipher B.V. already has this registration number in Netherlands",
      ),
    );
    expect(field("Legal name")).toHaveValue("Granite & Co Pty Ltd");
  });

  it("says when the holder is Archived", async () => {
    await archive(fairway);
    await openEdit(
      `/entities/${evergreen}/edit`,
      "Edit Evergreen Maintenance K.K.",
    );

    await choose("Country", "India");
    type("Registration number (optional)", "U70100MH2015PTC123456");
    save();

    await waitFor(() =>
      expect(errorFor("Registration number (optional)")).toBe(
        "Fairway Lettings Private Limited already has this registration number in India (archived)",
      ),
    );
  });

  it("goes to an Archived one's page, keeping the search", async () => {
    await archive(dunmore);
    renderAt(`/entities/${dunmore}/edit?q=dun&archived`, data);

    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Dunmore Estates (Pty) Ltd",
      }),
    ).toBeVisible();
    expect(location()).toBe(`/entities/${dunmore}?q=dun&archived`);
    expect(screen.queryByRole("link", { name: "Edit" })).toBeNull();
  });

  it.each(["01KJZZZZZZZZZZZZZZZZZZZZZZ", "not-an-id"])(
    "isn't found for %s",
    async (id) => {
      renderAt(`/entities/${id}/edit`, data);

      expect(
        await screen.findByRole("heading", { name: "Legal entity not found" }),
      ).toBeVisible();
    },
  );
});

describe("saving Edit", () => {
  it("goes to its page with an error toast if it was Archived meanwhile", async () => {
    const id = "01KJRQKXA0D619QC71HD0E262Y";
    await openEdit(
      `/entities/${id}/edit?q=harbour`,
      "Edit Harbour Property Group Ltda.",
    );
    type("Legal name", "Harbour Property Group Brasil Ltda.");
    await archive(id);

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Harbour Property Group Ltda.: it was archived by someone else",
      ),
    ).toBeVisible();
    await waitFor(() => expect(location()).toBe(`/entities/${id}?q=harbour`));
    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Harbour Property Group Ltda.",
      }),
    ).toBeVisible();
  });

  it("keeps the form with an error toast when the network fails", async () => {
    renderAt(`/entities/${recipherLtd}/edit`, data, { server: networkFailure });
    await screen.findByRole("heading", { name: /^Edit Recipher/ });
    type("Legal name", "Recipher Group Ltd");

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Recipher Group Ltd: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(field("Legal name")).toHaveValue("Recipher Group Ltd");
  });
});

describe("Edit's Payroll provider", () => {
  const liffey = "01KJ4M8Z2B3W5Q6R7T8V9PP004";

  /** Archives the seeded Payroll provider called `name`. */
  const archivePayrollProvider = (name: string) =>
    owner
      .updateTable("payrollProviders")
      .set({ archived: true })
      .where("name", "=", name)
      .execute();

  afterEach(async () => {
    await owner
      .updateTable("payrollProviders")
      .set({ archived: false })
      .where("archived", "=", true)
      .execute();
  });

  /** Adds an Internal Legal Entity in DE, run by `payrollProviderId`. */
  async function added(legalName: string, payrollProviderId: string) {
    const result = await data.addLegalEntity({
      belongsTo: "internal",
      legalName,
      country: "DE",
      region: null,
      registrationNumber: null,
      payrollProviderId,
      operationsTeamId: ukPayrollTeam,
      firstPayGroup: monthlyPayGroup,
    });
    if (!result.ok) throw new Error(result.failure);
    return result.value.id;
  }

  /** The opened picker's option for the Payroll provider called `name`. */
  async function payrollProviderOption(name: string) {
    // Once a select just closed has put its focus back, which it does a
    // moment later: the picker would close on losing focus to it.
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    fireEvent.click(field("Payroll provider"));
    const options = await screen.findAllByRole("option");
    return options.find(
      (option) => option.textContent?.replace(/(In|Ex)ternal$/, "") === name,
    );
  }

  /** The Legal Entity's header's Payroll provider detail. */
  const detail = () =>
    within(
      within(
        screen.getByRole("heading", { level: 2 }).closest("header")!,
      ).getByText("Payroll provider", { selector: "dt" })
        .nextElementSibling as HTMLElement,
    );

  it("fills in its Payroll provider", async () => {
    await openEdit(`/entities/${acmeLtd}/edit`, "Edit Acme Construction Ltd");

    expect(field("Payroll provider")).toHaveTextContent(
      "Northgate Payroll Services",
    );
  });

  it("changes it, showing it in the header and its Changes by name", async () => {
    const id = await added("Wechsel GmbH", liffey);
    await openEdit(`/entities/${id}/edit`, "Edit Wechsel GmbH");

    fireEvent.click((await payrollProviderOption("Lohnwerk GmbH"))!);
    save();

    await screen.findByRole("heading", { level: 2, name: "Wechsel GmbH" });
    expect(
      detail().getByRole("link", { name: "Lohnwerk GmbH" }),
    ).toHaveAttribute("href", "/providers/01KJ4M8Z2B3W5Q6R7T8V9PP005");
    fireEvent.click(screen.getByRole("link", { name: "Changes" }));
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(fieldsOf(edited!)).toEqual({
      "Payroll provider": "Liffey Payroll Bureau → Lohnwerk GmbH",
    });
  });

  it("keeps an Archived one it has, shown (archived), when it's untouched, and offers no other Archived one", async () => {
    const id = await added("Behalten GmbH", liffey);
    await archivePayrollProvider("Liffey Payroll Bureau");
    await archivePayrollProvider("Northgate Payroll Services");
    await openEdit(`/entities/${id}/edit`, "Edit Behalten GmbH");

    expect(field("Payroll provider")).toHaveTextContent(
      "Liffey Payroll Bureau (archived)",
    );
    expect(
      await payrollProviderOption("Liffey Payroll Bureau (archived)"),
    ).toBeDefined();
    expect(
      screen
        .getAllByRole("option")
        .some((option) => option.textContent?.startsWith("Northgate")),
    ).toBe(false);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    type("Legal name", "Behalten AG");
    save();

    await screen.findByRole("heading", { level: 2, name: "Behalten AG" });
    expect(
      detail().getByRole("link", { name: "Liffey Payroll Bureau (archived)" }),
    ).toBeVisible();
  });

  it("refuses a newly chosen one that was Archived meanwhile", async () => {
    const id = await added("Neu GmbH", liffey);
    await openEdit(`/entities/${id}/edit`, "Edit Neu GmbH");
    fireEvent.click((await payrollProviderOption("Lohnwerk GmbH"))!);
    await archivePayrollProvider("Lohnwerk GmbH");

    save();

    await waitFor(() =>
      expect(errorFor("Payroll provider")).toBe(
        "That payroll provider is archived now",
      ),
    );
  });

  it("refuses a newly chosen one that's no longer available", async () => {
    const id = await added("Weg GmbH", liffey);
    await openEdit(`/entities/${id}/edit`, "Edit Weg GmbH");
    form()
      .getByRole("button", { name: /^Save/ })
      .closest("form")!
      .querySelector<HTMLInputElement>(
        'input[name="payrollProviderId"]',
      )!.value = "01KJZZZZZZZZZZZZZZZZZZZZZZ";

    save();

    await waitFor(() =>
      expect(errorFor("Payroll provider")).toBe(
        "That payroll provider is no longer available",
      ),
    );
  });
});

describe("Edit's Operations team", () => {
  /** Adds an Internal Legal Entity in DE, operated by `operationsTeamId`. */
  async function added(legalName: string, operationsTeamId = ukPayrollTeam) {
    const result = await data.addLegalEntity({
      belongsTo: "internal",
      legalName,
      country: "DE",
      region: null,
      registrationNumber: null,
      payrollProviderId: "01KJ4M8Z2B3W5Q6R7T8V9PP005",
      operationsTeamId,
      firstPayGroup: monthlyPayGroup,
    });
    if (!result.ok) throw new Error(result.failure);
    return result.value.id;
  }

  /** Adds an Operations team, Archived if `archived`, returning its id. */
  async function addTeam(
    name: string,
    archived = false,
    kind: TeamKind = "payroll",
  ) {
    const added = await data.addOperationsTeam({
      name,
      kind,
      country: "DE",
      region: null,
    });
    if (!added.ok) throw new Error(added.failure);
    if (archived) await data.archiveOperationsTeam(added.value.id);
    return added.value.id;
  }

  /** The names the Operations team picker offers, once it's opened. */
  async function teamOptions() {
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    fireEvent.click(field("Operations team"));
    return (await screen.findAllByRole("option")).map(
      (option) => option.textContent,
    );
  }

  /** The Legal Entity's header's Operations team detail. */
  const detail = () =>
    within(
      within(
        screen.getByRole("heading", { level: 2 }).closest("header")!,
      ).getByText("Operations team", { selector: "dt" })
        .nextElementSibling as HTMLElement,
    );

  it("fills in its Operations team", async () => {
    await openEdit(`/entities/${recipherBv}/edit`, "Edit Recipher B.V.");

    expect(field("Operations team")).toHaveTextContent(
      "Netherlands Payroll Team",
    );
  });

  it("offers only the Payroll teams that aren't Archived", async () => {
    await addTeam("Kassel Payroll Team", true);
    await addTeam("Kassel Finance Team", false, "finance");
    const open = await addTeam("Bremen Payroll Team");
    const id = await added("Angebot GmbH", open);
    await openEdit(`/entities/${id}/edit`, "Edit Angebot GmbH");

    const options = await teamOptions();

    expect(options).toContain("Bremen Payroll Team");
    expect(options).toContain("UK Payroll Team");
    expect(options).not.toContain("Kassel Payroll Team");
    expect(options).not.toContain("Kassel Finance Team");
  });

  it("changes it, showing it in the header, linked, and in one Change by name", async () => {
    const id = await added("Teamwechsel GmbH");
    await openEdit(`/entities/${id}/edit`, "Edit Teamwechsel GmbH");

    await teamOptions();
    fireEvent.click(
      screen.getByRole("option", { name: "Netherlands Payroll Team" }),
    );
    save();

    await screen.findByRole("heading", { level: 2, name: "Teamwechsel GmbH" });
    expect(
      detail().getByRole("link", { name: "Netherlands Payroll Team" }),
    ).toHaveAttribute("href", "/teams/01KJ4M8Z2B3W5Q6R7T8V9TM003");
    fireEvent.click(screen.getByRole("link", { name: "Changes" }));
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(fieldsOf(edited!)).toEqual({
      "Operations team": "UK Payroll Team → Netherlands Payroll Team",
    });
  });

  it("makes one from before Operations teams choose one before it saves", async () => {
    const id = await added("Ohne Team GmbH");
    await owner
      .updateTable("legalEntities")
      .set({ operationsTeamId: null })
      .where("id", "=", id)
      .execute();
    await openEdit(`/entities/${id}/edit`, "Edit Ohne Team GmbH");

    expect(field("Operations team")).toHaveTextContent(
      "Choose an operations team",
    );
    save();

    expect(
      form().getByRole("button", { name: "Save (1 to fix)" }),
    ).toBeVisible();
    expect(errorFor("Operations team")).toBe("Choose an operations team");
  });

  it("refuses a newly chosen one that was Archived meanwhile", async () => {
    const team = await addTeam("Bald Archiviert Team");
    const id = await added("Bald GmbH");
    await openEdit(`/entities/${id}/edit`, "Edit Bald GmbH");
    await teamOptions();
    fireEvent.click(
      screen.getByRole("option", { name: "Bald Archiviert Team" }),
    );
    await data.archiveOperationsTeam(team);

    save();

    await waitFor(() =>
      expect(errorFor("Operations team")).toBe(
        "That operations team is archived now",
      ),
    );
  });
});
