import { newId, SYSTEM } from "@poc/db";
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
import { monthlyPayGroup } from "../test/pay-groups";
import { location, renderAt } from "../test/render";
import { ukPayrollTeam } from "../test/operations-teams.ts";

// The tests add Legal Entities and Pay groups, and Archive Payroll
// providers, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

const liffey = "01KJ4M8Z2B3W5Q6R7T8V9PP004";
const northgate = "01KJ4M8Z2B3W5Q6R7T8V9PP003";

afterEach(async () => {
  await owner
    .updateTable("payrollProviders")
    .set({ archived: false })
    .where("archived", "=", true)
    .execute();
});

/** Archives the seeded Payroll provider called `name`. */
const archiveProvider = (name: string) =>
  owner
    .updateTable("payrollProviders")
    .set({ archived: true })
    .where("name", "=", name)
    .execute();

/**
 * Adds an Internal Legal Entity in Ireland run by Liffey Payroll Bureau,
 * with a Monthly Pay group that follows it, giving their ids.
 */
async function addLegalEntity(legalName: string) {
  const result = await data.addLegalEntity({
    belongsTo: "internal",
    legalName,
    country: "IE",
    region: null,
    registrationNumber: null,
    payrollProviderId: liffey,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: monthlyPayGroup,
  });
  if (!result.ok) throw new Error(result.failure);
  const [monthly] = await data.listPayGroups(result.value.id);
  return { id: result.value.id, monthly: monthly!.id };
}

/** Adds a Weekly Pay group to the Legal Entity, naming `payrollProviderId`. */
async function addOverride(legalEntityId: string, payrollProviderId: string) {
  const id = newId();
  await owner
    .insertInto("payGroups")
    .values({
      id,
      legalEntityId,
      name: "Weekly",
      frequency: "weekly",
      periodStart: "2026-01-05",
      ruleKind: "last-day",
      payrollProviderId,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

const form = () =>
  within(screen.getByRole("region", { name: "Selected legal entity" }));
const field = (label: string) => form().getByLabelText(label);

/** Picks `option` from the select labelled `label`. */
async function choose(label: string, option: string) {
  fireEvent.click(field(label));
  fireEvent.keyDown(field(label), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

/**
 * The Payroll provider picker's options, once it's opened: after a select
 * just closed has put its focus back, which it does a moment later, as the
 * picker would close on losing focus to it.
 */
async function providerOptions() {
  await act(() => new Promise((resolve) => setTimeout(resolve)));
  fireEvent.click(field("Payroll provider"));
  return screen.findAllByRole("option");
}

/** Picks the Payroll provider `name`, or "Same as legal entity". */
async function chooseProvider(name: string) {
  const option = (await providerOptions()).find(
    (option) => option.textContent?.replace(/(In|Ex)ternal$/, "") === name,
  );
  fireEvent.click(option!);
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

/** Opens `url`, once the heading `title` shows. */
async function openAt(url: string, title: string) {
  renderAt(url, data);
  await screen.findByRole("heading", { name: title });
}

/** The Pay groups tab's row for the Pay group `name`, once it shows. */
async function row(name: string) {
  const rows = within(
    await screen.findByRole("list", { name: "Pay groups" }),
  ).getAllByRole("listitem");
  const found = rows.find(
    (row) => row.querySelector("[data-pay-group-name]")!.textContent === name,
  );
  if (!found) throw new Error(`No row for ${name}`);
  return found;
}

/** A row's Payroll provider line, if it has one. */
const providerLine = (row: HTMLElement) =>
  row.querySelector("[data-pay-group-payroll-provider]");

/** The newest Change on the Changes tab, by its fields' labels. */
async function newestChangeFields() {
  fireEvent.click(screen.getByRole("link", { name: "Changes" }));
  const [newest] = within(
    await screen.findByRole("list", { name: "Changes" }),
  ).getAllByRole("listitem");
  const fields = newest!.querySelector('dl[aria-label="Fields"]')!;
  return Object.fromEntries(
    [...fields.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling!.textContent,
    ]),
  );
}

describe("a Pay group's Payroll provider field", () => {
  it("comes last on Add pay group, Same as legal entity by default, offering it first, then the providers, its Legal Entity's Country's first", async () => {
    const { id } = await addLegalEntity("Field Ltd");
    await openAt(
      `/entities/${id}/pay-groups/new`,
      "Add a pay group to Field Ltd",
    );

    expect(field("Payroll provider")).toHaveTextContent("Same as legal entity");
    const labels = Array.from(
      form().getAllByText(/./, { selector: "label" }),
      (label) => label.textContent,
    );
    expect(labels.at(-1)).toBe("Payroll provider");
    expect(
      (await providerOptions()).map((option) => option.textContent),
    ).toEqual([
      "Same as legal entity",
      "Liffey Payroll BureauExternal",
      "Lohnwerk GmbHExternal",
      "Northgate Payroll ServicesExternal",
      "Recipher PayrollInternal",
      "Recipher Payroll NLInternal",
    ]);
  });

  it("adds a Pay group that names its own, shown on its row, its Added Change naming it", async () => {
    const { id } = await addLegalEntity("Override Ltd");
    await openAt(
      `/entities/${id}/pay-groups/new`,
      "Add a pay group to Override Ltd",
    );

    await choose("Pay frequency", "Monthly");
    await choose("Pay date rule", "On the last day of the period");
    fireEvent.change(field("Name"), { target: { value: "Contractors" } });
    await chooseProvider("Northgate Payroll Services");
    save();

    expect(await screen.findByText("Added Contractors")).toBeVisible();
    await waitFor(() => expect(location()).toBe(`/entities/${id}`));
    expect(providerLine(await row("Contractors"))).toHaveTextContent(
      "Provider: Northgate Payroll Services",
    );
    // One that follows its Legal Entity's says nothing extra.
    expect(providerLine(await row("Monthly"))).toBeNull();
    expect(await newestChangeFields()).toMatchObject({
      "Payroll provider": "Northgate Payroll Services",
    });
  });

  it("fills in Edit with its own, and goes back to following, with an Edited Change of only it", async () => {
    const { id } = await addLegalEntity("Back Ltd");
    await addOverride(id, northgate);
    const weekly = (await data.listPayGroups(id)).find(
      ({ name }) => name === "Weekly",
    )!.id;
    await openAt(`/entities/${id}/pay-groups/${weekly}/edit`, "Edit Weekly");

    expect(field("Payroll provider")).toHaveTextContent(
      "Northgate Payroll Services",
    );
    await chooseProvider("Same as legal entity");
    save();

    expect(await screen.findByText("Saved Weekly")).toBeVisible();
    expect(providerLine(await row("Weekly"))).toBeNull();
    expect(await newestChangeFields()).toEqual({
      "Payroll provider": "Northgate Payroll Services → Same as legal entity",
    });
  });

  it("keeps an Archived own one on Edit, shown (archived), when it's untouched", async () => {
    const { id } = await addLegalEntity("Keep Ltd");
    const weekly = await addOverride(id, northgate);
    await archiveProvider("Northgate Payroll Services");
    await openAt(`/entities/${id}/pay-groups/${weekly}/edit`, "Edit Weekly");

    expect(field("Payroll provider")).toHaveTextContent(
      "Northgate Payroll Services (archived)",
    );
    fireEvent.change(field("Name"), { target: { value: "Weekly hourly" } });
    save();

    expect(await screen.findByText("Saved Weekly hourly")).toBeVisible();
    expect(providerLine(await row("Weekly hourly"))).toHaveTextContent(
      "Provider: Northgate Payroll Services (archived)",
    );
  });

  it("refuses a newly chosen one that was Archived meanwhile", async () => {
    const { id, monthly } = await addLegalEntity("Stale Ltd");
    await openAt(`/entities/${id}/pay-groups/${monthly}/edit`, "Edit Monthly");
    await chooseProvider("Lohnwerk GmbH");
    await archiveProvider("Lohnwerk GmbH");

    save();

    await waitFor(() =>
      expect(errorFor("Payroll provider")).toBe(
        "That payroll provider is archived now",
      ),
    );
  });

  it("refuses a newly chosen one that's no longer available, on Add", async () => {
    const { id } = await addLegalEntity("Gone Ltd");
    await openAt(
      `/entities/${id}/pay-groups/new`,
      "Add a pay group to Gone Ltd",
    );
    await choose("Pay frequency", "Monthly");
    await choose("Pay date rule", "On the last day of the period");
    fireEvent.change(field("Name"), { target: { value: "Contractors" } });
    form()
      .getByRole("button", { name: /^Save/ })
      .closest("form")!
      .querySelector<HTMLInputElement>(
        'input[name="payGroupPayrollProviderId"]',
      )!.value = "01KJZZZZZZZZZZZZZZZZZZZZZZ";

    save();

    await waitFor(() =>
      expect(errorFor("Payroll provider")).toBe(
        "That payroll provider is no longer available",
      ),
    );
  });
});
