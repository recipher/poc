import { testDb } from "@poc/db/testing";
import { pickDate } from "@poc/ui/testing";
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
import { location, renderAt } from "../test/render";
import { networkFailure, serverError } from "../test/server-action";
import { expectNoToast } from "../test/toasts";

// The tests add Legal Entities and Archive Accounts, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";
const cobalt = "01KHHVYC00NXFW6B26SM9D5VRJ";

/** Some cases Archive an Account, a Legal Entity or a Payroll provider. */
afterEach(async () => {
  await owner
    .updateTable("payrollProviders")
    .set({ archived: false })
    .where("archived", "=", true)
    .execute();
  await owner
    .updateTable("accountCopies")
    .set({ archived: false })
    .where("archived", "=", true)
    .execute();
  await owner
    .updateTable("legalEntities")
    .set({ archived: false })
    .where("archived", "=", true)
    .execute();
});

const archive = (id: string) =>
  owner
    .updateTable("accountCopies")
    .set({ archived: true })
    .where("id", "=", id)
    .execute();

const form = () =>
  within(screen.getByRole("region", { name: "Selected legal entity" }));
/**
 * The field labelled `label`: the Legal Entity's, for Payroll provider,
 * which its First pay group has too, after it.
 */
const field = (label: string) => form().getAllByLabelText(label)[0]!;

/** The open Legal Entity's header, above its tabs. */
const header = () =>
  screen.getByRole("heading", { level: 2 }).closest("header")!;

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

/** Moves focus out of the field labelled `label`, as tabbing away does. */
const leave = (label: string) => fireEvent.focusOut(field(label));

/** Opens the field labelled `label`'s list. */
async function open(label: string) {
  fireEvent.click(field(label));
  fireEvent.keyDown(field(label), { key: "Enter" });
}

/** Picks `option` from the combobox or select labelled `label`. */
async function choose(label: string, option: string) {
  await open(label);
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

const save = () =>
  fireEvent.click(form().getByRole("button", { name: /^Save/ }));

/**
 * Saves as a browser that doesn't check the form would, so the server's
 * validation is what answers.
 */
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

/** Opens Add at `url`, once its form shows. */
async function openAdd(url = "/entities/new") {
  renderAt(url, data);
  await screen.findByRole("heading", { name: "Add a legal entity" });
}

/**
 * Fills in a valid Legal Entity, Belongs to aside, in Germany, run by
 * Lohnwerk GmbH, with a Monthly first Pay group.
 */
async function fillIn(legalName: string, registrationNumber = "") {
  type("Legal name", legalName);
  await choose("Country", "Germany");
  await choosePayrollProvider("Lohnwerk GmbH");
  await chooseOperationsTeam();
  type("Registration number (optional)", registrationNumber);
  await fillInPayGroup();
}

/** Picks the Operations team called `name`, the UK Payroll Team by default. */
async function chooseOperationsTeam(name = "UK Payroll Team") {
  await act(() => new Promise((resolve) => setTimeout(resolve)));
  await choose("Operations team", name);
}

/** Picks the Payroll provider called `name`. */
async function choosePayrollProvider(name: string) {
  fireEvent.click(await payrollProviderOption(name));
}

/**
 * Opens the Payroll provider picker, once a select just closed has put its
 * focus back, which it does a moment later: the picker would close on
 * losing focus to it.
 */
async function openPayrollProviders() {
  await act(() => new Promise((resolve) => setTimeout(resolve)));
  fireEvent.click(field("Payroll provider"));
}

/** The opened Payroll provider picker's option for the one called `name`. */
async function payrollProviderOption(name: string) {
  await openPayrollProviders();
  const options = await screen.findAllByRole("option");
  return options.find(
    (option) => option.textContent?.replace(/(In|Ex)ternal$/, "") === name,
  )!;
}

/** Fills in a Monthly first Pay group, paid on the last day of the period. */
async function fillInPayGroup() {
  await choose("Pay frequency", "Monthly");
  await choose("Pay date rule", "On the last day of the period");
}

/** The First pay group section of Add. */
const firstPayGroup = () =>
  within(form().getByRole("group", { name: "First pay group" }));

/** The options the select labelled `label` offers, once it's opened. */
async function optionsOf(label: string) {
  await open(label);
  const options = await screen.findAllByRole("option");
  const names = options.map((option) => option.textContent);
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
  return names;
}

describe("/entities/new", () => {
  it("opens from Add legal entity, keeping the list's search", async () => {
    renderAt("/entities?q=acme&belongs-to=internal", data);

    const add = await screen.findByRole("link", { name: "Add legal entity" });
    expect(add).toHaveAttribute(
      "href",
      "/entities/new?q=acme&belongs-to=internal",
    );
    fireEvent.click(add);

    expect(
      await screen.findByRole("heading", { name: "Add a legal entity" }),
    ).toBeVisible();
    expect(location()).toBe("/entities/new?q=acme&belongs-to=internal");
  });

  it("asks whom it belongs to, its legal name, Country and registration number", async () => {
    await openAdd();

    expect(field("Belongs to")).toHaveTextContent("Choose who it belongs to");
    expect(field("Legal name")).toHaveValue("");
    expect(form().getByText("As registered")).toBeVisible();
    expect(field("Country")).toHaveTextContent("Choose a country");
    expect(field("Registration number (optional)")).toHaveValue("");
    expect(form().getByText("Unique within its country")).toBeVisible();
  });

  it.each(["Legal name", "Registration number (optional)"])(
    "offers no browser suggestions on %s",
    async (label) => {
      await openAdd();

      expectNoSuggestions(field(label));
    },
  );

  it("offers Internal first, then the open Accounts by name, leaving Archived ones out", async () => {
    await archive(cobalt);
    await openAdd();

    await open("Belongs to");
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Choose who it belongs to",
      "Internal",
      "Acme Construction",
      "Brightside Homes",
      "Dunmore Estates",
      "Evergreen Maintenance",
      "Fairway Lettings",
      "Granite & Co",
      "Harbour Property Group",
    ]);
  });

  it.each([
    ["Internal", "internal", "Internal"],
    ["an open Account", acme, "Acme Construction"],
  ])(
    "pre-selects %s from the list's belongs-to",
    async (_case, belongsTo, shown) => {
      await openAdd(`/entities/new?belongs-to=${belongsTo}`);

      expect(field("Belongs to")).toHaveTextContent(shown);
    },
  );

  it("pre-selects nothing for an Archived Account's belongs-to", async () => {
    await archive(cobalt);
    await openAdd(`/entities/new?belongs-to=${cobalt}`);

    expect(field("Belongs to")).toHaveTextContent("Choose who it belongs to");
  });

  it("adds an Internal Legal Entity, opening it with a toast and keeping the search", async () => {
    await openAdd("/entities/new?q=gmbh");

    await choose("Belongs to", "Internal");
    await fillIn("  Recipher GmbH ", " HRB 98765 ");
    save();

    expect(
      await screen.findByRole("heading", { level: 2, name: "Recipher GmbH" }),
    ).toBeVisible();
    expect(location()).toMatch(/^\/entities\/[0-9A-Z]{26}\?q=gmbh$/);
    expect(await screen.findByText("Added Recipher GmbH")).toBeVisible();
    expect(
      within(header()).getByText("HRB 98765", { selector: "dd" }),
    ).toBeVisible();
  });

  it("adds its first Pay group with it, opening on its Pay groups tab, the rule in words in its header, with both Added Changes", async () => {
    await openAdd("/entities/new?belongs-to=internal");
    type("Legal name", "Recipher Payroll GmbH");
    await choose("Country", "Germany");
    await choosePayrollProvider("Lohnwerk GmbH");
    await chooseOperationsTeam();
    await choose("Pay frequency", "Fortnightly");
    await pickDate(field("Period start"), "2026-01-05");
    await choose("Pay date rule", "On a weekday");
    await choose("Weekday", "Friday");
    await choose("Which one", "The last in the period");
    save();

    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Recipher Payroll GmbH",
      }),
    ).toBeVisible();
    const inWords =
      "Fortnightly from Mon 5 Jan 2026 · paid on the last Friday of the period";
    expect(
      within(header()).getByText("Pay group", { selector: "dt" })
        .nextElementSibling,
    ).toHaveTextContent(inWords);
    const rows = within(
      await screen.findByRole("list", { name: "Pay groups" }),
    ).getAllByRole("listitem");
    expect(
      rows.map((row) => [
        row.querySelector("[data-pay-group-name]")!.textContent,
        row.querySelector("[data-pay-date-structure]")!.textContent,
      ]),
    ).toEqual([["Fortnightly", inWords]]);

    fireEvent.click(screen.getByRole("link", { name: "Changes" }));
    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(changes).toHaveLength(2);
    expect(changes[0]).toHaveTextContent(
      /^Added\s*Pay group Fortnightly\s*Alice/,
    );
    expect(changes[1]).toHaveTextContent(/^Added\s*Alice/);
  });

  it("asks for the first Pay group's name, Pay frequency and Pay date rule, and a period start only for a counted frequency", async () => {
    await openAdd();

    expect(firstPayGroup().getByLabelText("Name")).toHaveValue("");
    expect(field("Pay frequency")).toHaveTextContent("Choose a pay frequency");
    expect(field("Pay date rule")).toHaveTextContent("Choose a pay date rule");
    expect(form().queryByLabelText("Period start")).toBeNull();
    expect(await optionsOf("Pay frequency")).toEqual([
      "Weekly",
      "Fortnightly",
      "Four-weekly",
      "Semi-monthly",
      "Monthly",
      "Quarterly",
      "Half-yearly",
      "Annually",
    ]);

    for (const counted of [
      "Weekly",
      "Fortnightly",
      "Four-weekly",
      "Quarterly",
      "Half-yearly",
      "Annually",
    ]) {
      await choose("Pay frequency", counted);
      expect(field("Period start")).toHaveTextContent("Pick a date");
    }
    for (const calendar of ["Semi-monthly", "Monthly"]) {
      await choose("Pay frequency", calendar);
      expect(form().queryByLabelText("Period start")).toBeNull();
    }
  });

  it.each(["Name"])(
    "offers no browser suggestions on the Pay group's %s",
    async (label) => {
      await openAdd();

      expectNoSuggestions(field(label));
    },
  );

  it("pre-fills the name from the Pay frequency, until the Administrator types their own", async () => {
    await openAdd();

    await choose("Pay frequency", "Monthly");
    expect(field("Name")).toHaveValue("Monthly");
    await choose("Pay frequency", "Four-weekly");
    expect(field("Name")).toHaveValue("Four-weekly");

    type("Name", "Hourly staff");
    await choose("Pay frequency", "Weekly");
    expect(field("Name")).toHaveValue("Hourly staff");
  });

  it("offers a day of the month for Monthly, Quarterly, Half-yearly and Annually, and asks for each kind's parameters", async () => {
    await openAdd();

    for (const months of ["Quarterly", "Half-yearly", "Annually"]) {
      await choose("Pay frequency", months);
      expect(await optionsOf("Pay date rule")).toContain(
        "On a day of the month",
      );
    }

    await choose("Pay frequency", "Weekly");
    expect(await optionsOf("Pay date rule")).toEqual([
      "On the last day of the period",
      "Days before the period ends",
      "Days after the period ends",
      "On a weekday",
    ]);
    await choose("Pay frequency", "Monthly");
    expect(await optionsOf("Pay date rule")).toEqual([
      "On the last day of the period",
      "Days before the period ends",
      "Days after the period ends",
      "On a weekday",
      "On a day of the month",
    ]);

    await choose("Pay date rule", "On a day of the month");
    expect(field("Day of the month")).toHaveValue("");
    expect(await optionsOf("Month")).toEqual([
      "The period’s month",
      "The following month",
    ]);
    await choose("Pay date rule", "On a weekday");
    expect(form().queryByLabelText("Day of the month")).toBeNull();
    expect(await optionsOf("Which one")).toEqual([
      "The last in the period",
      "The first after the period ends",
    ]);
    await choose("Pay date rule", "Days before the period ends");
    expect(field("Days")).toHaveValue("");
    expect(form().getByText("1 to 31")).toBeVisible();
  });

  it("says why N is past one Pay period's length as it's left", async () => {
    await openAdd();
    await choose("Pay frequency", "Fortnightly");
    await choose("Pay date rule", "Days before the period ends");

    type("Days", "15");
    leave("Days");

    expect(errorFor("Days")).toBe(
      "Enter 1 to 14 days: no more than one fortnightly pay period",
    );
  });

  it("clears what a new Pay frequency rules out, flagging it and counting it on Save", async () => {
    await openAdd("/entities/new?belongs-to=internal");
    await fillIn("Recipher GmbH");
    await choose("Pay date rule", "On a day of the month");
    type("Day of the month", "25");
    await choose("Month", "The following month");

    await choose("Pay frequency", "Weekly");

    expect(field("Pay date rule")).toHaveTextContent("Choose a pay date rule");
    await waitFor(() =>
      expect(errorFor("Pay date rule")).toBe("Choose a pay date rule"),
    );
    expect(form().queryByLabelText("Day of the month")).toBeNull();

    await choose("Pay date rule", "Days after the period ends");
    type("Days", "20");
    await choose("Pay frequency", "Monthly");
    expect(field("Days")).toHaveValue("20");
    await choose("Pay frequency", "Semi-monthly");

    expect(field("Days")).toHaveValue("");
    await waitFor(() =>
      expect(errorFor("Days")).toBe(
        "Enter 1 to 15 days: no more than one semi-monthly pay period",
      ),
    );

    save();
    expect(
      form().getByRole("button", { name: "Save (1 to fix)" }),
    ).toBeVisible();
  });

  it("adds an Account's Legal Entity, with no registration number", async () => {
    await openAdd(`/entities/new?belongs-to=${acme}`);

    await fillIn("Acme Bau GmbH");
    save();

    expect(
      await screen.findByRole("heading", { level: 2, name: "Acme Bau GmbH" }),
    ).toBeVisible();
    expect(
      within(header()).getByText("Registration number", { selector: "dt" })
        .nextElementSibling,
    ).toHaveTextContent(/^None$/);
    expect(
      within(header()).getByRole("link", { name: "Acme Construction" }),
    ).toBeVisible();
  });

  it("checks each field as it's left, and counts what's left to fix on Save", async () => {
    await openAdd();

    type("Legal name", "  ");
    leave("Legal name");
    expect(errorFor("Legal name")).toBe("Enter a legal name");
    type("Registration number (optional)", "1".repeat(51));
    leave("Registration number (optional)");
    expect(errorFor("Registration number (optional)")).toBe(
      "Keep the registration number to 50 characters or fewer",
    );

    save();

    expect(
      form().getByRole("button", { name: "Save (9 to fix)" }),
    ).toBeVisible();
    expect(errorFor("Belongs to")).toBe("Choose who it belongs to");
    expect(errorFor("Country")).toBe("Choose a country");
    expect(errorFor("Payroll provider")).toBe("Choose a payroll provider");
    expect(errorFor("Operations team")).toBe("Choose an operations team");
    expect(errorFor("Name")).toBe("Enter a name");
    expect(errorFor("Pay frequency")).toBe("Choose a pay frequency");
    expect(errorFor("Pay date rule")).toBe("Choose a pay date rule");
  });

  it("shows the server's errors when the browser doesn't check", async () => {
    await openAdd();

    type("Legal name", "x".repeat(201));
    saveUnchecked();

    await waitFor(() =>
      expect(errorFor("Legal name")).toBe(
        "Keep the legal name to 200 characters or fewer",
      ),
    );
    expect(errorFor("Belongs to")).toBe("Choose who it belongs to");
    expect(errorFor("Country")).toBe("Choose a country");
    expect(errorFor("Payroll provider")).toBe("Choose a payroll provider");
    expect(errorFor("Operations team")).toBe("Choose an operations team");
    expect(errorFor("Pay frequency")).toBe("Choose a pay frequency");
    expect(errorFor("Pay date rule")).toBe("Choose a pay date rule");
    expect(location()).toBe("/entities/new");
  });

  it("shows the server's errors for the first Pay group when the browser doesn't check", async () => {
    await openAdd("/entities/new?belongs-to=internal");
    await fillIn("Recipher GmbH");
    await choose("Pay frequency", "Weekly");
    await choose("Pay date rule", "Days after the period ends");
    type("Days", "8");
    saveUnchecked();

    await waitFor(() =>
      expect(errorFor("Days")).toBe(
        "Enter 1 to 7 days: no more than one weekly pay period",
      ),
    );
    expect(errorFor("Period start")).toBe(
      "Choose the date a pay period starts",
    );
    expect(location()).toBe("/entities/new?belongs-to=internal");
    await expectNoToast();
  });

  it("returns the form when the Account was Archived while adding", async () => {
    await openAdd(`/entities/new?belongs-to=${cobalt}`);
    await fillIn("Cobalt GmbH");
    await archive(cobalt);

    save();

    await waitFor(() =>
      expect(errorFor("Belongs to")).toBe("That account is archived now"),
    );
    expect(field("Legal name")).toHaveValue("Cobalt GmbH");
    await expectNoToast();
  });

  it("returns the form when the Account is no longer available", async () => {
    await openAdd(`/entities/new?belongs-to=${acme}`);
    await fillIn("Gone GmbH");
    // As if Entities' Copy never had it: a stale picker's choice.
    form()
      .getByRole("button", { name: /^Save/ })
      .closest("form")!
      .querySelector<HTMLInputElement>('input[name="belongsTo"]')!.value =
      "01KJZZZZZZZZZZZZZZZZZZZZZZ";

    save();

    await waitFor(() =>
      expect(errorFor("Belongs to")).toBe(
        "That account is no longer available",
      ),
    );
  });

  it("names the holder of a registration number already held in the Country", async () => {
    await openAdd("/entities/new?belongs-to=internal");
    type("Legal name", "Recipher Scotland Ltd");
    await choose("Country", "United Kingdom");
    await choosePayrollProvider("Northgate Payroll Services");
    await chooseOperationsTeam();
    type("Registration number (optional)", "sc123456");
    await fillInPayGroup();

    save();

    await waitFor(() =>
      expect(errorFor("Registration number (optional)")).toBe(
        "Acme Construction (Scotland) Ltd already has this registration number in United Kingdom",
      ),
    );
  });

  it("says when the holder is Archived", async () => {
    await owner
      .updateTable("legalEntities")
      .set({ archived: true })
      .where("legalName", "=", "Recipher B.V.")
      .execute();
    await openAdd("/entities/new?belongs-to=internal");
    type("Legal name", "Recipher Holland B.V.");
    await choose("Country", "Netherlands");
    await choosePayrollProvider("Recipher Payroll NL");
    await chooseOperationsTeam();
    type("Registration number (optional)", "81234567");
    await fillInPayGroup();

    save();

    await waitFor(() =>
      expect(errorFor("Registration number (optional)")).toBe(
        "Recipher B.V. already has this registration number in Netherlands (archived)",
      ),
    );
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])("keeps the form with an error toast when %s", async (_case, server) => {
    renderAt("/entities/new?belongs-to=internal", data, { server });
    await screen.findByRole("heading", { name: "Add a legal entity" });
    await fillIn("Recipher GmbH");

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Recipher GmbH: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(location()).toBe("/entities/new?belongs-to=internal");
    expect(field("Legal name")).toHaveValue("Recipher GmbH");
  });
});

describe("/entities/new's Payroll provider", () => {
  /** Archives the seeded Payroll provider called `name`. */
  const archivePayrollProvider = (name: string) =>
    owner
      .updateTable("payrollProviders")
      .set({ archived: true })
      .where("name", "=", name)
      .execute();

  /**
   * The Payroll provider picker's options' text, once it's opened. It
   * closes the picker again, then waits for the picker to put focus back on
   * its trigger, which it does a moment later. Otherwise that focus would
   * close the next list opened.
   */
  async function payrollProviderOptions() {
    await openPayrollProviders();
    const options = await screen.findAllByRole("option");
    const names = options.map((option) => option.textContent);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    return names;
  }

  it("asks for one, after Country", async () => {
    await openAdd();

    expect(field("Payroll provider")).toHaveTextContent(
      "Choose a payroll provider",
    );
    const labels = Array.from(
      form().getAllByText(/^(Country|Payroll provider)$/, {
        selector: "label",
      }),
      (label) => label.textContent,
    );
    // Then the First pay group's own, last in its section.
    expect(labels).toEqual(["Country", "Payroll provider", "Payroll provider"]);
  });

  it("offers the open ones by name, each with its kind, leaving Archived ones out", async () => {
    await archivePayrollProvider("Northgate Payroll Services");
    await openAdd();

    expect(await payrollProviderOptions()).toEqual([
      "Choose a payroll provider",
      "Liffey Payroll BureauExternal",
      "Lohnwerk GmbHExternal",
      "Recipher PayrollInternal",
      "Recipher Payroll NLInternal",
    ]);
  });

  it("offers the Legal Entity's Country's first, as it's chosen", async () => {
    await openAdd();

    await choose("Country", "Ireland");
    expect((await payrollProviderOptions()).slice(1)).toEqual([
      "Liffey Payroll BureauExternal",
      "Lohnwerk GmbHExternal",
      "Northgate Payroll ServicesExternal",
      "Recipher PayrollInternal",
      "Recipher Payroll NLInternal",
    ]);

    await choose("Country", "United Kingdom");
    expect((await payrollProviderOptions()).slice(1, 3)).toEqual([
      "Northgate Payroll ServicesExternal",
      "Recipher PayrollInternal",
    ]);
  });

  it("shows each one's Country's flag", async () => {
    await openAdd();

    const option = await payrollProviderOption("Lohnwerk GmbH");
    expect(
      await within(option).findByRole("img", { name: "Germany" }),
    ).toBeInTheDocument();
  });

  it("adds a Legal Entity run by one in another Country, showing it in its header, linked to its page", async () => {
    await openAdd("/entities/new?belongs-to=internal");
    type("Legal name", "Recipher Lohn GmbH");
    await choose("Country", "Germany");
    await choosePayrollProvider("Recipher Payroll NL");
    await chooseOperationsTeam();
    await fillInPayGroup();
    save();

    await screen.findByRole("heading", {
      level: 2,
      name: "Recipher Lohn GmbH",
    });
    const detail = within(header()).getByText("Payroll provider", {
      selector: "dt",
    }).nextElementSibling as HTMLElement;
    expect(
      within(detail).getByRole("link", { name: "Recipher Payroll NL" }),
    ).toHaveAttribute("href", "/providers/01KJ4M8Z2B3W5Q6R7T8V9PP002");
  });

  it("returns the form when the chosen one was Archived while adding", async () => {
    await openAdd("/entities/new?belongs-to=internal");
    await fillIn("Geschlossen GmbH");
    await archivePayrollProvider("Lohnwerk GmbH");

    save();

    await waitFor(() =>
      expect(errorFor("Payroll provider")).toBe(
        "That payroll provider is archived now",
      ),
    );
    expect(field("Legal name")).toHaveValue("Geschlossen GmbH");
    await expectNoToast();
  });

  it("returns the form when the chosen one is no longer available", async () => {
    await openAdd("/entities/new?belongs-to=internal");
    await fillIn("Verschwunden GmbH");
    // As if it were gone: a stale picker's choice.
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
    expect(
      (await data.searchLegalEntities("Verschwunden")).legalEntities,
    ).toEqual([]);
  });
});

describe("/entities/new's Operations team", () => {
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

  it("asks for one, offering only the Payroll teams that aren't Archived, by name", async () => {
    await addTeam("Archived Add Team", true);
    await addTeam("Finance Add Team", false, "finance");
    await openAdd();

    expect(field("Operations team")).toHaveTextContent(
      "Choose an operations team",
    );
    const options = await optionsOf("Operations team");
    expect(options).toEqual(
      expect.arrayContaining([
        "Choose an operations team",
        "Netherlands Payroll Team",
        "UK Payroll Team",
      ]),
    );
    expect(options).not.toContain("Archived Add Team");
    expect(options).not.toContain("Finance Add Team");
  });

  it("offers a restored team again", async () => {
    const team = await addTeam("Restored Add Team", true);
    await data.restoreOperationsTeam(team);
    await openAdd();

    expect(await optionsOf("Operations team")).toContain("Restored Add Team");
  });

  it("adds a Legal Entity operated by it, showing it in its header, linked to its page", async () => {
    await openAdd("/entities/new?belongs-to=internal");
    type("Legal name", "Betrieben GmbH");
    await choose("Country", "Germany");
    await choosePayrollProvider("Lohnwerk GmbH");
    await chooseOperationsTeam("Netherlands Payroll Team");
    await fillInPayGroup();
    save();

    await screen.findByRole("heading", { level: 2, name: "Betrieben GmbH" });
    const detail = within(header()).getByText("Operations team", {
      selector: "dt",
    }).nextElementSibling as HTMLElement;
    expect(
      within(detail).getByRole("link", { name: "Netherlands Payroll Team" }),
    ).toHaveAttribute("href", "/teams/01KJ4M8Z2B3W5Q6R7T8V9TM003");
  });

  it("returns the form when the chosen one was Archived while adding", async () => {
    const team = await addTeam("Soon Archived Add Team");
    await openAdd("/entities/new?belongs-to=internal");
    await fillIn("Teamlos GmbH");
    await chooseOperationsTeam("Soon Archived Add Team");
    await data.archiveOperationsTeam(team);

    save();

    await waitFor(() =>
      expect(errorFor("Operations team")).toBe(
        "That operations team is archived now",
      ),
    );
    expect(
      (await data.searchLegalEntities("Teamlos GmbH")).legalEntities,
    ).toEqual([]);
  });
});

describe("/entities/new's First pay group's Payroll provider", () => {
  /** The First pay group's Payroll provider picker. */
  const payGroupPayrollProvider = () =>
    firstPayGroup().getByLabelText("Payroll provider");

  /** Picks the First pay group's Payroll provider called `name`. */
  async function choosePayGroupPayrollProvider(name: string) {
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    fireEvent.click(payGroupPayrollProvider());
    const options = await screen.findAllByRole("option");
    fireEvent.click(
      options.find(
        (option) => option.textContent?.replace(/(In|Ex)ternal$/, "") === name,
      )!,
    );
  }

  it("is Same as legal entity by default, offering it first, then the providers, the Legal Entity's Country's first", async () => {
    await openAdd();
    await choose("Country", "Ireland");

    expect(payGroupPayrollProvider()).toHaveTextContent("Same as legal entity");
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    fireEvent.click(payGroupPayrollProvider());
    expect(
      (await screen.findAllByRole("option")).map(
        (option) => option.textContent,
      ),
    ).toEqual([
      "Same as legal entity",
      "Liffey Payroll BureauExternal",
      "Lohnwerk GmbHExternal",
      "Northgate Payroll ServicesExternal",
      "Recipher PayrollInternal",
      "Recipher Payroll NLInternal",
    ]);
  });

  it("adds a first Pay group that names its own, shown on its row", async () => {
    await openAdd("/entities/new?belongs-to=internal");
    await fillIn("Eigene Lohn GmbH");
    await choosePayGroupPayrollProvider("Northgate Payroll Services");
    save();

    await screen.findByRole("heading", { level: 2, name: "Eigene Lohn GmbH" });
    const [row] = within(
      await screen.findByRole("list", { name: "Pay groups" }),
    ).getAllByRole("listitem");
    expect(
      row!.querySelector("[data-pay-group-payroll-provider]"),
    ).toHaveTextContent("Provider: Northgate Payroll Services");
  });

  it("returns the form, at its field, when its chosen one was Archived while adding", async () => {
    await openAdd("/entities/new?belongs-to=internal");
    await fillIn("Erste Geschlossen GmbH");
    await choosePayGroupPayrollProvider("Northgate Payroll Services");
    await owner
      .updateTable("payrollProviders")
      .set({ archived: true })
      .where("name", "=", "Northgate Payroll Services")
      .execute();

    save();

    await waitFor(() =>
      expect(payGroupPayrollProvider()).toHaveAttribute("aria-invalid", "true"),
    );
    expect(
      document.getElementById(
        payGroupPayrollProvider().getAttribute("aria-describedby")!,
      )?.textContent,
    ).toBe("That payroll provider is archived now");
    expect(field("Payroll provider")).not.toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });
});
