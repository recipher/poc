import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { Country } from "@poc/ui/lib/countries";
import { pickDate } from "@poc/ui/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { payDateStructureColumnsOf } from "../data/pay-groups.server";
import type { PayDateStructure } from "../lib/pay-groups";
import { expectNoSuggestions } from "../test/no-suggestions";
import { openPayGroupActions } from "../test/pay-group-actions";
import { recipherPayroll } from "../test/payroll-providers";
import { addSchedulablePayGroup, holdCountryYears } from "../test/schedules";
import { location, renderAt } from "../test/render";
import { networkFailure } from "../test/server-action";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// The tests add and edit Pay groups, so they get their own database. Each
// case adds its own Legal Entity.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

/** Adds an Internal Legal Entity with no Pay group, returning its id. */
async function addLegalEntity(archived = false) {
  const id = newId();
  await owner
    .insertInto("legalEntities")
    .values({
      id,
      legalName: `Payroll ${id} Ltd`,
      country: "GB",
      registrationNumber: null,
      accountId: null,
      payrollProviderId: recipherPayroll,
      archived,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

const legalNameOf = (id: string) => `Payroll ${id} Ltd`;

const lastDay: PayDateStructure = {
  frequency: "monthly",
  periodStart: null,
  rule: { kind: "last-day" },
};

/** Gives the Legal Entity a Pay group, returning its id. */
async function addPayGroup(
  legalEntityId: string,
  name: string,
  { archived = false, structure = lastDay } = {},
) {
  const id = newId();
  await owner
    .insertInto("payGroups")
    .values({
      id,
      legalEntityId,
      name,
      ...payDateStructureColumnsOf(structure),
      archived,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

/** Archives the Legal Entity with `id`, as Archive does. */
const archiveLegalEntity = (id: string) =>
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

/** The Pay groups tab's rows' names, once they show. */
async function rowNames() {
  return within(await screen.findByRole("list", { name: "Pay groups" }))
    .getAllByRole("listitem")
    .map((row) => row.querySelector("[data-pay-group-name]")!.textContent);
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

describe("/entities/:id/pay-groups/new", () => {
  it("opens from Add pay group, at the bottom of the Pay groups tab, keeping the list's search", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    renderAt(`/entities/${id}?q=payroll`, data);

    await rowNames();
    const add = screen.getByRole("link", { name: "Add pay group" });
    expect(add).toHaveAttribute(
      "href",
      `/entities/${id}/pay-groups/new?q=payroll`,
    );
    fireEvent.click(add);

    expect(
      await screen.findByRole("heading", {
        name: `Add a pay group to ${legalNameOf(id)}`,
      }),
    ).toBeVisible();
    expect(location()).toBe(`/entities/${id}/pay-groups/new?q=payroll`);
    // In place of the Legal Entity's page.
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("asks for the Pay group's fields, its name pre-filled from the Pay frequency", async () => {
    const id = await addLegalEntity();
    await openAt(
      `/entities/${id}/pay-groups/new`,
      `Add a pay group to ${legalNameOf(id)}`,
    );

    expect(field("Name")).toHaveValue("");
    expectNoSuggestions(field("Name"));
    await choose("Pay frequency", "Four-weekly");

    expect(field("Name")).toHaveValue("Four-weekly");
    expect(field("Period start")).toHaveTextContent("Pick a date");
  });

  it("adds it, going to the Pay groups tab with a toast, keeping the search, with its Added Change", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    await openAt(
      `/entities/${id}/pay-groups/new?q=payroll`,
      `Add a pay group to ${legalNameOf(id)}`,
    );

    await choose("Pay frequency", "Weekly");
    type("Name", "Weekly hourly");
    await pickDate(field("Period start"), "2026-01-05");
    await choose("Pay date rule", "Days after the period ends");
    type("Days", "5");
    save();

    expect(await screen.findByText("Added Weekly hourly")).toBeVisible();
    await waitFor(() => expect(location()).toBe(`/entities/${id}?q=payroll`));
    expect(await rowNames()).toEqual(["Monthly", "Weekly hourly"]);
    expect(
      (await row("Weekly hourly")).querySelector("[data-pay-date-structure]"),
    ).toHaveTextContent(
      "Weekly from Mon 5 Jan 2026 · paid 5 days after the period ends",
    );

    fireEvent.click(screen.getByRole("link", { name: "Changes" }));
    const [added] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(added).toHaveTextContent(/Pay group Weekly hourly/);
    expect(added).toHaveTextContent(/Added/);
  });

  it("adds a Quarterly one from the 1st of a month, refusing any other day", async () => {
    const id = await addLegalEntity();
    await openAt(
      `/entities/${id}/pay-groups/new`,
      `Add a pay group to ${legalNameOf(id)}`,
    );

    await choose("Pay frequency", "Quarterly");
    expect(
      form().getByText("The 1st of a month one of its pay periods starts on"),
    ).toBeVisible();
    await pickDate(field("Period start"), "2027-02-02");
    await choose("Pay date rule", "On a day of the month");
    type("Day of the month", "25");
    await choose("Month", "The month after it");
    save();

    expect(await errorFor("Period start")).toBe(
      "Choose the 1st of a month: a quarterly pay period starts on one",
    );

    await pickDate(field("Period start"), "2027-02-01");
    save();

    expect(await screen.findByText("Added Quarterly")).toBeVisible();
    expect(
      (await row("Quarterly")).querySelector("[data-pay-date-structure]"),
    ).toHaveTextContent(
      "Quarterly from Mon 1 Feb 2027 · paid on the 25th of the following month",
    );
  });

  it("checks each field as Add a legal entity does, counting what's left to fix", async () => {
    const id = await addLegalEntity();
    await openAt(
      `/entities/${id}/pay-groups/new`,
      `Add a pay group to ${legalNameOf(id)}`,
    );

    save();

    expect(
      form().getByRole("button", { name: "Save (3 to fix)" }),
    ).toBeVisible();
    expect(errorFor("Name")).toBe("Enter a name");
    expect(errorFor("Pay frequency")).toBe("Choose a pay frequency");
    expect(errorFor("Pay date rule")).toBe("Choose a pay date rule");
  });

  it("says when another of the Legal Entity's Pay groups has the name, ignoring case", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    await openAt(
      `/entities/${id}/pay-groups/new`,
      `Add a pay group to ${legalNameOf(id)}`,
    );

    await choose("Pay frequency", "Monthly");
    type("Name", "MONTHLY");
    await choose("Pay date rule", "On the last day of the period");
    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        `${legalNameOf(id)} already has a pay group called Monthly`,
      ),
    );
    expect(field("Name")).toHaveValue("MONTHLY");
  });

  it("says when the one with the name is Archived", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Weekly", { archived: true });
    await openAt(
      `/entities/${id}/pay-groups/new`,
      `Add a pay group to ${legalNameOf(id)}`,
    );

    await choose("Pay frequency", "Monthly");
    type("Name", "weekly");
    await choose("Pay date rule", "On the last day of the period");
    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        `${legalNameOf(id)} already has a pay group called Weekly (archived)`,
      ),
    );
  });

  it("goes to an Archived Legal Entity's page, keeping the search", async () => {
    const id = await addLegalEntity(true);
    renderAt(`/entities/${id}/pay-groups/new?q=payroll`, data);

    expect(
      await screen.findByRole("heading", { level: 2, name: legalNameOf(id) }),
    ).toBeVisible();
    expect(location()).toBe(`/entities/${id}?q=payroll`);
  });

  it.each(["01KJZZZZZZZZZZZZZZZZZZZZZZ", "not-an-id"])(
    "isn't found for %s",
    async (id) => {
      renderAt(`/entities/${id}/pay-groups/new`, data);

      expect(
        await screen.findByRole("heading", { name: "Legal entity not found" }),
      ).toBeVisible();
    },
  );

  it("goes to the Legal Entity's page with an error toast if it was Archived meanwhile", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    await openAt(
      `/entities/${id}/pay-groups/new?q=payroll`,
      `Add a pay group to ${legalNameOf(id)}`,
    );
    await choose("Pay frequency", "Semi-monthly");
    await choose("Pay date rule", "On the last day of the period");
    await archiveLegalEntity(id);

    save();

    expect(
      await screen.findByText(
        `Couldn’t save ${legalNameOf(id)}: it was archived by someone else`,
      ),
    ).toBeVisible();
    await waitFor(() => expect(location()).toBe(`/entities/${id}?q=payroll`));
    expect(await rowNames()).toEqual(["Monthly"]);
  });

  it("keeps the form with an error toast when the network fails", async () => {
    const id = await addLegalEntity();
    renderAt(`/entities/${id}/pay-groups/new`, data, {
      server: networkFailure,
    });
    await screen.findByRole("heading", {
      name: `Add a pay group to ${legalNameOf(id)}`,
    });
    await choose("Pay frequency", "Monthly");
    await choose("Pay date rule", "On the last day of the period");

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Monthly: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(field("Name")).toHaveValue("Monthly");
  });
});

describe("/entities/:id/pay-groups/:payGroupId/edit", () => {
  it("opens from each row's Edit, keeping the list's search", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    const archived = await addPayGroup(id, "Old weekly", { archived: true });
    renderAt(`/entities/${id}?q=payroll`, data);
    fireEvent.click(
      await screen.findByRole("switch", { name: "Show archived" }),
    );

    expect(
      within(
        await openPayGroupActions(await row("Old weekly"), "Old weekly"),
      ).getByRole("menuitem", { name: "Edit" }),
    ).toHaveAttribute(
      "href",
      `/entities/${id}/pay-groups/${archived}/edit?q=payroll`,
    );
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    const edit = within(
      await openPayGroupActions(await row("Monthly"), "Monthly"),
    ).getByRole("menuitem", { name: "Edit" });
    expect(edit).toHaveAttribute(
      "href",
      `/entities/${id}/pay-groups/${monthly}/edit?q=payroll`,
    );
    fireEvent.click(edit);

    expect(
      await screen.findByRole("heading", { name: "Edit Monthly" }),
    ).toBeVisible();
    expect(location()).toBe(
      `/entities/${id}/pay-groups/${monthly}/edit?q=payroll`,
    );
  });

  it("fills in the form", async () => {
    const id = await addLegalEntity();
    const fortnightly = await addPayGroup(id, "Site staff", {
      structure: {
        frequency: "fortnightly",
        periodStart: "2026-01-05",
        rule: {
          kind: "weekday",
          weekday: "friday",
          placement: "last-of-period",
        },
      },
    });
    await openAt(
      `/entities/${id}/pay-groups/${fortnightly}/edit`,
      "Edit Site staff",
    );

    expect(field("Name")).toHaveValue("Site staff");
    expect(field("Pay frequency")).toHaveTextContent("Fortnightly");
    expect(field("Period start")).toHaveTextContent("5 Jan 2026");
    expect(field("Pay date rule")).toHaveTextContent("On a weekday");
    expect(field("Weekday")).toHaveTextContent("Friday");
    expect(field("Which one")).toHaveTextContent("The last in the period");

    // Its name doesn't follow the Pay frequency.
    await choose("Pay frequency", "Weekly");
    expect(field("Name")).toHaveValue("Site staff");
  });

  it("saves every field, going to the Pay groups tab with a toast, with an Edited Change of only what changed", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    await openAt(
      `/entities/${id}/pay-groups/${monthly}/edit?q=payroll`,
      "Edit Monthly",
    );

    type("Name", "Monthly salaried");
    await choose("Pay date rule", "On a day of the month");
    type("Day of the month", "25");
    await choose("Month", "The period’s month");
    save();

    expect(await screen.findByText("Saved Monthly salaried")).toBeVisible();
    await waitFor(() => expect(location()).toBe(`/entities/${id}?q=payroll`));
    expect(
      (await row("Monthly salaried")).querySelector(
        "[data-pay-date-structure]",
      ),
    ).toHaveTextContent("Monthly · paid on the 25th of the month");

    fireEvent.click(screen.getByRole("link", { name: "Changes" }));
    const [edited] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(/Edited/);
    expect(edited).toHaveTextContent(/Pay group Monthly salaried/);
    expect(fieldsOf(edited!)).toEqual({
      Name: "Monthly → Monthly salaried",
      "Pay date rule":
        "on the last day of the period → on the 25th of the month",
    });
  });

  it("clears what a new Pay frequency rules out", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly", {
      structure: {
        frequency: "monthly",
        periodStart: null,
        rule: { kind: "day-of-month", day: 25, month: "period-month" },
      },
    });
    await openAt(`/entities/${id}/pay-groups/${monthly}/edit`, "Edit Monthly");

    await choose("Pay frequency", "Weekly");

    expect(field("Pay date rule")).toHaveTextContent("Choose a pay date rule");
    await waitFor(() =>
      expect(errorFor("Pay date rule")).toBe("Choose a pay date rule"),
    );
    save();
    expect(
      form().getByRole("button", { name: "Save (2 to fix)" }),
    ).toBeVisible();
    expect(errorFor("Period start")).toBe(
      "Choose the date a pay period starts",
    );
  });

  it("says when another of the Legal Entity's Pay groups has the name", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly hourly", { archived: true });
    await openAt(`/entities/${id}/pay-groups/${monthly}/edit`, "Edit Monthly");

    type("Name", "weekly HOURLY");
    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        `${legalNameOf(id)} already has a pay group called Weekly hourly (archived)`,
      ),
    );
  });

  it("goes to an Archived Legal Entity's page, keeping the search", async () => {
    const id = await addLegalEntity(true);
    const monthly = await addPayGroup(id, "Monthly");
    renderAt(`/entities/${id}/pay-groups/${monthly}/edit?q=payroll`, data);

    expect(
      await screen.findByRole("heading", { level: 2, name: legalNameOf(id) }),
    ).toBeVisible();
    expect(location()).toBe(`/entities/${id}?q=payroll`);
  });

  it.each([
    ["another Legal Entity's Pay group", "ours", "theirs"],
    ["an unknown Pay group", "ours", "01KJZZZZZZZZZZZZZZZZZZZZZZ"],
    ["a malformed Pay group id", "ours", "not-an-id"],
    ["an unknown Legal Entity", "01KJZZZZZZZZZZZZZZZZZZZZZZ", "theirs"],
    ["a malformed Legal Entity id", "not-an-id", "theirs"],
  ])("isn't found for %s", async (_, legalEntity, payGroup) => {
    const ours = await addLegalEntity();
    const theirs = await addPayGroup(await addLegalEntity(), "Monthly");
    const ids: Record<string, string> = { ours, theirs };
    renderAt(
      `/entities/${ids[legalEntity] ?? legalEntity}/pay-groups/${ids[payGroup] ?? payGroup}/edit`,
      data,
    );

    expect(
      await screen.findByRole("heading", { name: "Legal entity not found" }),
    ).toBeVisible();
  });

  it("goes to the Legal Entity's page with an error toast if it was Archived meanwhile", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    await openAt(`/entities/${id}/pay-groups/${monthly}/edit`, "Edit Monthly");
    type("Name", "Monthly salaried");
    await archiveLegalEntity(id);

    save();

    expect(
      await screen.findByText(
        `Couldn’t save ${legalNameOf(id)}: it was archived by someone else`,
      ),
    ).toBeVisible();
    await waitFor(() => expect(location()).toBe(`/entities/${id}`));
    expect(await rowNames()).toEqual(["Monthly"]);
  });
});

describe("the Pay groups tab's links to the Pay group form", () => {
  it("leaves out Add pay group and Edit on an Archived Legal Entity", async () => {
    const id = await addLegalEntity(true);
    await addPayGroup(id, "Monthly");
    renderAt(`/entities/${id}`, data);

    await rowNames();
    expect(screen.queryByRole("link", { name: "Add pay group" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Actions for Monthly" }),
    ).toBeNull();
  });

  it("links the empty state, and the header's None, to Add pay group", async () => {
    const id = await addLegalEntity();
    renderAt(`/entities/${id}?q=payroll`, data);

    const note = await screen.findByRole("note");
    expect(note).toHaveTextContent(/^No pay group yet: add one$/);
    expect(within(note).getByRole("link", { name: "add one" })).toHaveAttribute(
      "href",
      `/entities/${id}/pay-groups/new?q=payroll`,
    );
    expect(screen.getByRole("link", { name: "None" })).toHaveAttribute(
      "href",
      `/entities/${id}/pay-groups/new?q=payroll`,
    );
  });

  it("leaves the header's None unlinked on an Archived Legal Entity", async () => {
    const id = await addLegalEntity(true);
    renderAt(`/entities/${id}`, data);

    expect(await screen.findByRole("note")).toHaveTextContent(
      /^No pay group yet$/,
    );
    expect(screen.queryByRole("link", { name: "None" })).toBeNull();
    const payGroup = screen.getByText("Pay group", { selector: "dt" });
    expect(payGroup.nextElementSibling).toHaveTextContent(/^None$/);
  });
});

describe("the Pay group form, once the Pay group has Schedules (ADR 0060)", () => {
  /** Today: Friday 11 December 2026, so Dec 2026 is the first period. */
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Approves the Pay group's Draft for Dec 2026, making it Live. */
  async function approveDecember(payGroupId: string) {
    const [december] = await data.listSchedules(payGroupId);
    await data.approveSchedules(payGroupId, [december!.draft!.id]);
  }

  /**
   * A Monthly Pay group in `country` with Drafts for Dec 2026 and Jan
   * 2027, December approved if `live`: its ids.
   */
  async function withSchedules(country: Country, live: boolean) {
    const ids = await addSchedulablePayGroup(owner, data, country);
    await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(ids.payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });
    if (live) await approveDecember(ids.payGroupId);
    return ids;
  }

  /** Opens the Edit form of the Pay group `ids` names, `name`. */
  const openEdit = (
    {
      legalEntityId,
      payGroupId,
    }: { legalEntityId: string; payGroupId: string },
    name = "Monthly",
  ) =>
    openAt(
      `/entities/${legalEntityId}/pay-groups/${payGroupId}/edit`,
      `Edit ${name}`,
    );

  /** The line under the field labelled `label`. */
  const helpFor = (label: string) =>
    document.getElementById(field(label).getAttribute("aria-describedby")!)
      ?.textContent;

  const keepTheirDates =
    "Live schedules keep their dates: generate again to apply a change";

  it("shows the Pay frequency read-only, saying why, and hints that Live schedules keep their dates", async () => {
    await openEdit(await withSchedules("LT", true));

    expect(field("Pay frequency")).toHaveValue("Monthly");
    expect(field("Pay frequency")).toHaveAttribute("readonly");
    expect(helpFor("Pay frequency")).toBe(
      "Fixed: this pay group has live schedules",
    );
    expect(helpFor("Pay date rule")).toBe(keepTheirDates);
    expect(helpFor("Milestone set")).toBe(keepTheirDates);
    expect(helpFor("Payroll provider")).toBe(keepTheirDates);
  });

  it("shows the Period start of a Weekly one read-only", async () => {
    const ids = await withSchedules("LU", true);
    // Weekly, as the owner, behind the Schedules' back.
    await owner
      .updateTable("payGroups")
      .set({
        frequency: "weekly",
        periodStart: "2026-12-07",
        milestoneSetId: null,
      })
      .where("id", "=", ids.payGroupId)
      .execute();
    await openEdit(ids);

    expect(field("Pay frequency")).toHaveValue("Weekly");
    expect(field("Period start")).toHaveValue("7 Dec 2026");
    expect(field("Period start")).toHaveAttribute("readonly");
    expect(helpFor("Period start")).toBe(
      "Fixed: this pay group has live schedules",
    );
  });

  it("refuses a new Pay frequency on the server", async () => {
    const ids = await withSchedules("LV", true);
    await openEdit(ids);
    // As a form not shown read-only would send it.
    form()
      .getByRole("button", { name: /^Save/ })
      .closest("form")!
      .querySelector<HTMLInputElement>('input[name="frequency"]')!.value =
      "semi-monthly";

    save();

    await waitFor(() =>
      expect(errorFor("Pay frequency")).toBe(
        "Fixed: this pay group has live schedules",
      ),
    );
    const [payGroup] = await data.listPayGroups(ids.legalEntityId);
    expect(payGroup!.frequency).toBe("monthly");
  });

  it("warns that a new Pay frequency discards the Drafts, with no hint, when none is Live", async () => {
    await openEdit(await withSchedules("EE", false));

    expect(field("Pay frequency")).not.toHaveAttribute("readonly");
    expect(helpFor("Pay frequency")).toBe(
      "Changing this discards 2 draft schedules",
    );
    expect(helpFor("Pay date rule")).toBe("");
  });

  it("says at the field when an approval overtook the save", async () => {
    const ids = await withSchedules("HR", false);
    await openEdit(ids);
    await choose("Pay frequency", "Weekly");
    await pickDate(field("Period start"), "2026-12-07");
    await approveDecember(ids.payGroupId);

    save();

    await waitFor(() =>
      expect(errorFor("Pay frequency")).toBe(
        "Fixed: this pay group has live schedules now",
      ),
    );
    const [payGroup] = await data.listPayGroups(ids.legalEntityId);
    expect(payGroup!.frequency).toBe("monthly");
  });
});
