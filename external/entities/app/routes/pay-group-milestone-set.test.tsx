import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets";
import { monthlyPayGroup } from "../test/pay-groups";
import { recipherPayroll } from "../test/payroll-providers";
import { location, renderAt } from "../test/render";
import { ukPayrollTeam } from "../test/operations-teams.ts";

// The tests add Legal Entities, Pay groups and Milestone sets, and Archive
// sets, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** Leaves only the seeded defaults, still the defaults. */
afterEach(() => removeAddedMilestoneSets(owner));

/**
 * Adds an Internal Legal Entity in GB with a Monthly Pay group naming
 * `milestoneSetId`, or following the default, giving their ids.
 */
async function addLegalEntity(
  legalName: string,
  milestoneSetId: string | null = null,
) {
  const result = await data.addLegalEntity({
    belongsTo: "internal",
    legalName,
    country: "GB",
    region: null,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: { ...monthlyPayGroup, milestoneSetId },
  });
  if (!result.ok) throw new Error(result.failure);
  const [monthly] = await data.listPayGroups(result.value.id);
  return { id: result.value.id, monthly: monthly!.id };
}

/** Adds an open Internal Monthly set, by default, called `name`. */
const addMonthlySet = (
  name: string,
  options: Partial<Parameters<typeof addMilestoneSet>[1]> = {},
) => addMilestoneSet(owner, { name, frequency: "monthly", ...options });

const form = () =>
  within(screen.getByRole("region", { name: "Selected legal entity" }));
/** The field labelled `label`: the Legal Entity's, where Add has two. */
const field = (label: string) => form().getAllByLabelText(label)[0]!;

/** Picks `option` from the select labelled `label`. */
async function choose(label: string, option: string) {
  fireEvent.click(field(label));
  fireEvent.keyDown(field(label), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

/** The options the select labelled `label` offers, once it's opened. */
async function optionsOf(label: string) {
  fireEvent.click(field(label));
  fireEvent.keyDown(field(label), { key: "Enter" });
  const options = await screen.findAllByRole("option");
  const names = options.map((option) => option.textContent);
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
  return names;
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

/** A row's Milestone set line. */
const milestoneSetLine = (row: HTMLElement) =>
  row.querySelector<HTMLElement>("[data-pay-group-milestone-set]");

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

describe("a Pay group's Milestone set field", () => {
  it("offers Default alone until the Pay frequency's chosen, then Default (<name>) and the open sets of its frequency and kind", async () => {
    await addMonthlySet("Spare monthly");
    await addMonthlySet("Shut monthly", { archived: true });
    await addMonthlySet("Theirs monthly", { kind: "external" });
    await addMilestoneSet(owner, { name: "Spare weekly" });
    const { id } = await addLegalEntity("Offers Ltd");
    await openAt(
      `/entities/${id}/pay-groups/new`,
      "Add a pay group to Offers Ltd",
    );

    expect(field("Milestone set")).toHaveTextContent("Default");
    expect(await optionsOf("Milestone set")).toEqual(["Default"]);
    await choose("Pay frequency", "Monthly");

    expect(field("Milestone set")).toHaveTextContent(
      "Default (Monthly (internal))",
    );
    expect(await optionsOf("Milestone set")).toEqual([
      "Default (Monthly (internal))",
      "Monthly (internal)",
      "Spare monthly",
    ]);
  });

  it("resets to Default when the Pay frequency changes", async () => {
    await addMonthlySet("Reset monthly");
    const { id } = await addLegalEntity("Resets Ltd");
    await openAt(
      `/entities/${id}/pay-groups/new`,
      "Add a pay group to Resets Ltd",
    );
    await choose("Pay frequency", "Monthly");
    await choose("Milestone set", "Reset monthly");

    await choose("Pay frequency", "Semi-monthly");

    expect(field("Milestone set")).toHaveTextContent(
      "Default (Semi-monthly (internal))",
    );
    expect(
      form()
        .getByRole("button", { name: /^Save/ })
        .closest("form")!
        .querySelector<HTMLInputElement>('input[name="milestoneSetId"]')!.value,
    ).toBe("");
  });

  it("adds a Pay group that names one, shown on its row linking to its page, its Added Change naming it", async () => {
    const set = await addMonthlySet("Named monthly");
    const { id } = await addLegalEntity("Names Ltd");
    await openAt(
      `/entities/${id}/pay-groups/new`,
      "Add a pay group to Names Ltd",
    );
    await choose("Pay frequency", "Monthly");
    await choose("Pay date rule", "On the last day of the period");
    fireEvent.change(field("Name"), { target: { value: "Contractors" } });
    await choose("Milestone set", "Named monthly");
    save();

    expect(await screen.findByText("Added Contractors")).toBeVisible();
    await waitFor(() => expect(location()).toBe(`/entities/${id}`));
    const line = milestoneSetLine(await row("Contractors"))!;
    expect(line).toHaveTextContent("Milestone set: Named monthly");
    expect(
      within(line).getByRole("link", { name: "Named monthly" }),
    ).toHaveAttribute("href", `/milestones/${set}`);
    // One that follows the default says so.
    expect(milestoneSetLine(await row("Monthly"))).toHaveTextContent(
      "Milestone set: Default",
    );
    expect(await newestChangeFields()).toMatchObject({
      "Milestone set": "Named monthly",
    });
  });

  it("links a Pay group's Default to the default set it follows now", async () => {
    const { id, monthly } = await addLegalEntity("Follows Ltd");
    const followed = await data.findEffectiveMilestoneSet(id, monthly);
    await openAt(`/entities/${id}`, "Follows Ltd");

    const line = milestoneSetLine(await row("Monthly"))!;
    expect(line).toHaveTextContent("Milestone set: Default");
    expect(within(line).getByRole("link", { name: "Default" })).toHaveAttribute(
      "href",
      `/milestones/${followed!.id}`,
    );
  });

  it("fills in Edit with the set it names, and goes back to Default, with an Edited Change of only it", async () => {
    const set = await addMonthlySet("Back monthly");
    const { id, monthly } = await addLegalEntity("Back Ltd", set);
    await openAt(`/entities/${id}/pay-groups/${monthly}/edit`, "Edit Monthly");

    expect(field("Milestone set")).toHaveTextContent("Back monthly");
    await choose("Milestone set", "Default (Monthly (internal))");
    save();

    expect(await screen.findByText("Saved Monthly")).toBeVisible();
    expect(milestoneSetLine(await row("Monthly"))).toHaveTextContent(
      "Milestone set: Default",
    );
    expect(await newestChangeFields()).toEqual({
      "Milestone set": "Back monthly → Default",
    });
  });

  it("keeps an Archived set it names on Edit, marked (archived), when it's untouched", async () => {
    const set = await addMonthlySet("Kept monthly");
    const { id, monthly } = await addLegalEntity("Keeps Ltd", set);
    await data.archiveMilestoneSet(set);
    await openAt(`/entities/${id}/pay-groups/${monthly}/edit`, "Edit Monthly");

    expect(field("Milestone set")).toHaveTextContent("Kept monthly (archived)");
    fireEvent.change(field("Name"), { target: { value: "Monthly salaried" } });
    save();

    expect(await screen.findByText("Saved Monthly salaried")).toBeVisible();
    expect(milestoneSetLine(await row("Monthly salaried"))).toHaveTextContent(
      "Milestone set: Kept monthly (archived)",
    );
  });

  it("refuses a newly chosen set that was Archived meanwhile, with why", async () => {
    const set = await addMonthlySet("Stale monthly");
    const { id, monthly } = await addLegalEntity("Stale Ltd");
    await openAt(`/entities/${id}/pay-groups/${monthly}/edit`, "Edit Monthly");
    await choose("Milestone set", "Stale monthly");
    await data.archiveMilestoneSet(set);

    save();

    await waitFor(() =>
      expect(errorFor("Milestone set")).toBe(
        "That milestone set is archived now",
      ),
    );
  });

  it("refuses a set of another Pay frequency, with why", async () => {
    const weekly = await addMilestoneSet(owner, { name: "Sneaky weekly" });
    const { id, monthly } = await addLegalEntity("Sneaky Ltd");
    await openAt(`/entities/${id}/pay-groups/${monthly}/edit`, "Edit Monthly");
    form()
      .getByRole("button", { name: /^Save/ })
      .closest("form")!
      .querySelector<HTMLInputElement>('input[name="milestoneSetId"]')!.value =
      weekly;

    save();

    await waitFor(() =>
      expect(errorFor("Milestone set")).toBe(
        "That milestone set is for another pay frequency",
      ),
    );
  });
});

describe("a Pay group's Off-cycle milestone set", () => {
  it("is never offered, and refused when sent, as the pools never cross", async () => {
    await addMilestoneSet(owner, { name: "Monthly bonus", frequency: null });
    const { id, monthly } = await addLegalEntity("Pools Ltd");
    await openAt(`/entities/${id}/pay-groups/${monthly}/edit`, "Edit Monthly");
    expect(await optionsOf("Milestone set")).not.toContain("Monthly bonus");
    form()
      .getByRole("button", { name: /^Save/ })
      .closest("form")!
      .querySelector<HTMLInputElement>('input[name="milestoneSetId"]')!.value =
      (
        await owner
          .selectFrom("milestoneSets")
          .select("id")
          .where("name", "=", "Off-cycle (internal)")
          .executeTakeFirstOrThrow()
      ).id;

    save();

    await waitFor(() =>
      expect(errorFor("Milestone set")).toBe(
        "That milestone set is for another pay frequency",
      ),
    );
  });
});

describe("Add a legal entity's First pay group's Milestone set", () => {
  it("offers the sets of the kind its Belongs to makes it", async () => {
    await addMonthlySet("Theirs monthly", { kind: "external" });
    renderAt("/entities/new", data);
    await screen.findByRole("heading", { name: "Add a legal entity" });
    await choose("Pay frequency", "Monthly");
    expect(field("Milestone set")).toHaveTextContent(/^Default$/);

    // Radix restores focus after a Select closes. Opening the Belongs to
    // combobox sooner lets that focus change dismiss it before the click.
    await waitFor(() => expect(field("Pay frequency")).toHaveFocus());
    await choose("Belongs to", "Acme Construction");

    await waitFor(() =>
      expect(field("Milestone set")).toHaveTextContent(
        "Default (Monthly (external))",
      ),
    );
    expect(await optionsOf("Milestone set")).toEqual([
      "Default (Monthly (external))",
      "Monthly (external)",
      "Theirs monthly",
    ]);
    await waitFor(() => expect(field("Milestone set")).toHaveFocus());
    await choose("Belongs to", "Internal");
    await waitFor(() =>
      expect(field("Milestone set")).toHaveTextContent(
        "Default (Monthly (internal))",
      ),
    );
    expect(await optionsOf("Milestone set")).toEqual([
      "Default (Monthly (internal))",
      "Monthly (internal)",
    ]);
  });
});
