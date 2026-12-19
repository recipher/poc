import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { payDateMilestone, type Milestone } from "../lib/milestone-sets";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets";
import { expectNoSuggestions } from "../test/no-suggestions";
import { location, renderAt } from "../test/render";
import { networkFailure, serverError } from "../test/server-action";
import { expectNoToast } from "../test/toasts";

// The tests add and edit Milestone sets, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** Leaves only the seeded defaults. */
afterEach(() => removeAddedMilestoneSets(owner));

/** A Milestone, before the Pay date unless `changes` say otherwise. */
const milestone = (name: string, changes: Partial<Milestone> = {}) => ({
  name,
  side: "before" as const,
  days: 2,
  role: null,
  legalEntity: true,
  account: false,
  payrollProvider: false,
  operationsTeam: false,
  ...changes,
});

/** A Weekly External set: Approval, the Pay date, then Payslips. */
const approvals = {
  name: "Weekly approvals",
  kind: "external",
  milestones: [
    milestone("Approval", { role: "payroll-approval", account: true }),
    payDateMilestone,
    milestone("Payslips", { side: "after", days: 1, payrollProvider: true }),
  ],
} as const;

const form = () =>
  within(screen.getByRole("region", { name: "Selected milestone set" }));

/** The set's own field labelled `label`, above its Milestones. */
const field = (label: string) =>
  within(form().getByRole("group", { name: "Milestone set" })).getByLabelText(
    label,
  );
const radio = (name: string) => form().getByRole("radio", { name });

/** The Milestones' list on the form. */
const milestoneList = () => form().getByRole("list", { name: "Milestones" });

/** The Milestones' rows, in order. */
const rows = () => within(milestoneList()).getAllByRole("listitem");

/** The side the row's Milestone is submitted with. */
const sideOf = (row: HTMLElement) =>
  row.querySelector<HTMLInputElement>('input[type="hidden"][name$="side"]')!
    .value;

/** Each row's name and side, as the form submits them. */
function order() {
  return rows().map((row) => {
    const name = within(row).queryByLabelText("Name");
    if (!name) return row.querySelector("[data-name]")!.textContent;
    const side = sideOf(row) === "after" ? "After" : "Before";
    return `${(name as HTMLInputElement).value} ${side}`;
  });
}

function type(control: HTMLElement, value: string) {
  fireEvent.change(control, { target: { value } });
}

/** Picks `option` from the select `control`. */
async function choose(control: HTMLElement, option: string) {
  fireEvent.click(control);
  fireEvent.keyDown(control, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

/** The row at `index`'s controls. */
function rowAt(index: number) {
  const row = within(rows()[index]!);
  return {
    name: () => row.getByLabelText("Name"),
    days: () => row.getByLabelText("Days"),
    role: () => row.getByLabelText("Role"),
    party: (name: string) => row.getByRole("checkbox", { name }),
    queryParty: (name: string) => row.queryByRole("checkbox", { name }),
    parties: () => row.getByRole("group", { name: "Parties" }),
    button: (name: string) => row.getByRole("button", { name }),
    queryButton: (name: string) => row.queryByRole("button", { name }),
  };
}

/** Fills in the row at `index` as a Milestone `name`, `days` away. */
function fillRow(index: number, name: string, days: string) {
  const row = rowAt(index);
  type(row.name(), name);
  type(row.days(), days);
  fireEvent.click(row.party("Legal entity"));
}

const addBefore = () =>
  fireEvent.click(
    form().getByRole("button", { name: "Add milestone before the pay date" }),
  );
const addAfter = () =>
  fireEvent.click(
    form().getByRole("button", { name: "Add milestone after the pay date" }),
  );

const save = () =>
  fireEvent.click(form().getByRole("button", { name: /^Save/ }));

/** The error shown for, and describing, `control`. */
function errorFor(control: HTMLElement) {
  expect(control).toHaveAttribute("aria-invalid", "true");
  return document.getElementById(control.getAttribute("aria-describedby")!)
    ?.textContent;
}

/** Opens Add at `url`, once its form shows. */
async function openAdd(url = "/milestones/new") {
  renderAt(url, data);
  await screen.findByRole("heading", { name: "Add a milestone set" });
}

/** Opens the Milestone set `id`'s Edit, once its form shows. */
async function openEdit(id: string, search = "") {
  renderAt(`/milestones/${id}/edit${search}`, data);
  await screen.findByRole("heading", { name: /^Edit / });
}

describe("/milestones/new", () => {
  it("opens from Add milestone set, keeping the list's search", async () => {
    renderAt("/milestones?q=weekly&kind=external", data);

    fireEvent.click(
      await screen.findByRole("link", { name: "Add milestone set" }),
    );

    expect(
      await screen.findByRole("heading", { name: "Add a milestone set" }),
    ).toBeVisible();
    expect(location()).toBe("/milestones/new?q=weekly&kind=external");
  });

  it("asks for its name, Pay frequency and kind, starting with the Pay date alone", async () => {
    await openAdd();

    expect(field("Name")).toHaveValue("");
    expectNoSuggestions(field("Name"));
    expect(field("Pay frequency")).toHaveTextContent("Choose a pay frequency");
    expect(radio("Internal")).not.toBeChecked();
    expect(radio("External")).not.toBeChecked();
    expect(order()).toEqual(["Pay date"]);
  });

  it("pre-selects the Pay frequency and kind from the list's filters", async () => {
    await openAdd("/milestones/new?frequency=fortnightly&kind=external");

    expect(field("Pay frequency")).toHaveTextContent("Fortnightly");
    expect(radio("External")).toBeChecked();
  });

  it("keeps the Pay date fixed: its name, its Legal Entity alone, no role, and nothing to remove or move", async () => {
    await openAdd();

    const payDate = within(rows()[0]!);
    expect(payDate.getByText("Pay date")).toBeVisible();
    expect(payDate.getByText("Legal entity")).toBeVisible();
    expect(payDate.queryByRole("textbox")).not.toBeInTheDocument();
    expect(payDate.queryByRole("combobox")).not.toBeInTheDocument();
    expect(payDate.queryByRole("button", { name: "Remove" })).toBeNull();
    expect(payDate.queryByRole("button", { name: "Move up" })).toBeNull();
    expect(payDate.queryByRole("button", { name: "Move down" })).toBeNull();
    expect(payDate.queryByRole("button", { name: /^Drag/ })).toBeNull();
  });

  it("adds Milestones before and after the Pay date, each with Name, Role, Days and Parties", async () => {
    await openAdd("/milestones/new?frequency=weekly&kind=external");

    addBefore();
    addAfter();
    addBefore();

    expect(order()).toEqual([" Before", " Before", "Pay date", " After"]);
    const row = rowAt(0);
    expect(row.name()).toHaveValue("");
    expect(row.days()).toHaveValue("");
    expect(within(rows()[0]!).getByText("0 to 7")).toBeVisible();
    expect(row.role()).toHaveTextContent("None");
    expect(within(row.parties()).getAllByRole("checkbox")).toHaveLength(4);
    expect(row.party("Legal entity")).not.toBeChecked();
    expect(row.party("Account")).not.toBeChecked();
    expect(row.party("Payroll provider")).not.toBeChecked();
    expect(row.party("Operations team")).not.toBeChecked();
    expect(row.button("Remove")).toBeVisible();
    expect(row.button("Drag to reorder")).toBeVisible();
    expect(row.button("Move up")).toBeDisabled();
    expect(row.button("Move down")).toBeEnabled();
    expect(rowAt(3).button("Move down")).toBeDisabled();
  });

  it("has no Side field, a Milestone's side following its place", async () => {
    await openAdd();

    addBefore();
    addAfter();

    expect(within(rows()[0]!).queryByLabelText("Side")).toBeNull();
    expect(within(rows()[0]!).queryByText("Side")).toBeNull();
    expect(sideOf(rows()[0]!)).toBe("before");
    expect(sideOf(rows()[2]!)).toBe("after");
  });

  it("offers None and the Milestone roles", async () => {
    await openAdd();
    addBefore();

    fireEvent.click(rowAt(0).role());
    fireEvent.keyDown(rowAt(0).role(), { key: "Enter" });

    expect(
      (await screen.findAllByRole("option")).map(
        (option) => option.textContent,
      ),
    ).toEqual([
      "None",
      "Input cutoff",
      "Payroll approval",
      "Funding due",
      "Payslips issued",
      "Tax filing",
      "Pension submission",
      "Journal posted",
    ]);
  });

  it("offers Account as a Party only on an External set", async () => {
    await openAdd("/milestones/new?kind=external");
    addBefore();
    fireEvent.click(rowAt(0).party("Account"));

    fireEvent.click(radio("Internal"));

    expect(rowAt(0).queryParty("Account")).toBeNull();
    fireEvent.click(radio("External"));
    expect(rowAt(0).party("Account")).not.toBeChecked();
  });

  it.each(["internal", "external"])(
    "adds a Milestone with the Operations team as its only Party, on an %s set",
    async (kind) => {
      await openAdd(`/milestones/new?frequency=weekly&kind=${kind}`);
      type(field("Name"), `Ops checked ${kind}`);
      addBefore();
      fillRow(0, "Checks", "1");
      fireEvent.click(rowAt(0).party("Legal entity"));
      fireEvent.click(rowAt(0).party("Operations team"));

      save();

      const page = await screen.findByRole("article");
      expect(
        within(within(page).getByRole("list", { name: "Milestones" }))
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual([
        "ChecksOperations team1 day before Pay date",
        "Pay dateLegal entity",
      ]);
    },
  );

  it("removes a Milestone", async () => {
    await openAdd();
    addBefore();
    addAfter();
    type(rowAt(0).name(), "Approval");

    fireEvent.click(rowAt(0).button("Remove"));

    expect(order()).toEqual(["Pay date", " After"]);
  });

  it("moves Milestones up and down, across the Pay date, changing side and keeping their gaps", async () => {
    await openAdd("/milestones/new?frequency=weekly");
    addBefore();
    addBefore();
    addAfter();
    fillRow(0, "Cutoff", "3");
    fillRow(1, "Approval", "1");
    fillRow(3, "Payslips", "2");

    fireEvent.click(rowAt(0).button("Move down"));
    expect(order()).toEqual([
      "Approval Before",
      "Cutoff Before",
      "Pay date",
      "Payslips After",
    ]);

    fireEvent.click(rowAt(1).button("Move down"));
    expect(order()).toEqual([
      "Approval Before",
      "Pay date",
      "Cutoff After",
      "Payslips After",
    ]);
    expect(rowAt(2).days()).toHaveValue("3");

    fireEvent.click(rowAt(3).button("Move up"));
    fireEvent.click(rowAt(2).button("Move up"));
    expect(order()).toEqual([
      "Approval Before",
      "Payslips Before",
      "Pay date",
      "Cutoff After",
    ]);
    expect(rowAt(1).days()).toHaveValue("2");
  });

  it("adds a set, opening its page with a toast and keeping the search", async () => {
    await openAdd("/milestones/new?q=weekly&frequency=weekly&kind=external");
    type(field("Name"), "  Weekly with approval ");
    addBefore();
    addAfter();
    fillRow(0, " Approval ", "2");
    await choose(rowAt(0).role(), "Payroll approval");
    fireEvent.click(rowAt(0).party("Account"));
    fillRow(2, "Payslips", "0");

    save();

    const page = await screen.findByRole("article");
    expect(
      within(page).getByRole("heading", {
        level: 2,
        name: "Weekly with approval",
      }),
    ).toBeVisible();
    expect(await screen.findByText("Added Weekly with approval")).toBeVisible();
    expect(location()).toMatch(
      /^\/milestones\/[0-9A-Z]{26}\?q=weekly&frequency=weekly&kind=external$/,
    );
    expect(
      within(within(page).getByRole("list", { name: "Milestones" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "ApprovalPayroll approvalLegal entity, Account2 days before Pay date",
      "Pay dateLegal entity",
      "PayslipsLegal entityOn the same day as Pay date",
    ]);
  });

  it("checks each field as it's left, and counts what's left to fix on Save", async () => {
    await openAdd("/milestones/new?frequency=weekly&kind=internal");
    addBefore();
    addAfter();
    type(rowAt(0).days(), "8");
    fireEvent.focusOut(rowAt(0).days());
    expect(errorFor(rowAt(0).days())).toBe(
      "Enter 0 to 7 days: no more than one weekly pay period",
    );

    type(rowAt(2).name(), "pay date");
    save();

    expect(
      form().getByRole("button", { name: "Save (7 to fix)" }),
    ).toBeVisible();
    expect(errorFor(field("Name"))).toBe("Enter a name");
    expect(errorFor(rowAt(0).name())).toBe("Enter a name");
    expect(errorFor(rowAt(2).name())).toBe(
      "There’s already a milestone called Pay date",
    );
    expect(
      within(rows()[0]!).getByText("Choose at least one party"),
    ).toBeVisible();
  });

  it("holds a Quarterly set's gaps to one quarterly pay period, 92 days", async () => {
    await openAdd("/milestones/new?frequency=quarterly&kind=internal");
    type(field("Name"), "Quarterly bonus");
    addBefore();
    fillRow(0, "Bonus pool agreed", "93");
    fireEvent.focusOut(rowAt(0).days());
    expect(errorFor(rowAt(0).days())).toBe(
      "Enter 0 to 92 days: no more than one quarterly pay period",
    );

    type(rowAt(0).days(), "92");
    save();

    const page = await screen.findByRole("article");
    expect(await screen.findByText("Added Quarterly bonus")).toBeVisible();
    expect(
      within(within(page).getByRole("list", { name: "Milestones" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Bonus pool agreedLegal entity92 days before Pay date",
      "Pay dateLegal entity",
    ]);
  });

  it("refuses a role two Milestones play", async () => {
    await openAdd("/milestones/new?frequency=weekly&kind=internal");
    type(field("Name"), "Twice");
    addBefore();
    addAfter();
    fillRow(0, "Cutoff", "1");
    fillRow(2, "Late cutoff", "1");
    await choose(rowAt(0).role(), "Input cutoff");
    await choose(rowAt(2).role(), "Input cutoff");

    save();

    expect(errorFor(rowAt(2).role())).toBe(
      "Another milestone already has this role",
    );
  });

  it("names an Annual set already called that", async () => {
    await openAdd("/milestones/new?frequency=annually&kind=external");
    type(field("Name"), "Annually (external)");

    save();

    await waitFor(() =>
      expect(errorFor(field("Name"))).toBe(
        "There’s already an annual external milestone set called Annually (external)",
      ),
    );
  });

  it("names the set its frequency and kind already have by that name, ignoring case, keeping the Milestones as they were", async () => {
    await openAdd("/milestones/new?frequency=monthly&kind=internal");
    type(field("Name"), "monthly (INTERNAL)");
    addAfter();
    addBefore();
    fillRow(0, "Cutoff", "4");
    fillRow(2, "Payslips", "1");
    fireEvent.click(rowAt(2).button("Move up"));

    save();

    await waitFor(() =>
      expect(errorFor(field("Name"))).toBe(
        "There’s already a monthly internal milestone set called Monthly (internal)",
      ),
    );
    expect(order()).toEqual(["Cutoff Before", "Payslips Before", "Pay date"]);
    expect(rowAt(1).days()).toHaveValue("1");
    expect(rowAt(1).party("Legal entity")).toBeChecked();
    expect(location()).toBe("/milestones/new?frequency=monthly&kind=internal");
    await expectNoToast();
  });

  it("says when the one already called that is Archived", async () => {
    await addMilestoneSet(owner, { name: "Old weekly", archived: true });
    await openAdd("/milestones/new?frequency=weekly&kind=internal");
    type(field("Name"), "Old Weekly");

    save();

    await waitFor(() =>
      expect(errorFor(field("Name"))).toBe(
        "There’s already a weekly internal milestone set called Old weekly (archived)",
      ),
    );
  });

  it("offers the Off-cycle pool after each Pay frequency", async () => {
    await openAdd();

    const frequency = field("Pay frequency");
    fireEvent.click(frequency);
    fireEvent.keyDown(frequency, { key: "Enter" });

    expect(
      (await screen.findAllByRole("option")).map(
        (option) => option.textContent,
      ),
    ).toEqual([
      "Weekly",
      "Fortnightly",
      "Four-weekly",
      "Semi-monthly",
      "Monthly",
      "Quarterly",
      "Half-yearly",
      "Annually",
      "Off-cycle",
    ]);
  });

  it("adds an Off-cycle milestone set, each gap capped at 31 days", async () => {
    await openAdd("/milestones/new?frequency=off-cycle&kind=internal");
    expect(field("Pay frequency")).toHaveTextContent("Off-cycle");
    type(field("Name"), "Bonus run");
    addBefore();
    expect(within(rows()[0]!).getByText("0 to 31")).toBeVisible();
    fillRow(0, "Funding", "32");
    fireEvent.focusOut(rowAt(0).days());
    expect(errorFor(rowAt(0).days())).toBe(
      "Enter 0 to 31 days: no more than 31 days for an off-cycle",
    );

    type(rowAt(0).days(), "31");
    save();

    const page = await screen.findByRole("article");
    expect(
      within(page).getByRole("heading", { level: 2, name: "Bonus run" }),
    ).toBeVisible();
    expect(within(page).getByText("Off-cycle")).toBeVisible();
    expect(location()).toMatch(
      /^\/milestones\/[0-9A-Z]{26}\?frequency=off-cycle&kind=internal$/,
    );
  });

  it("names the Off-cycle set already called that within the pool", async () => {
    await openAdd("/milestones/new?frequency=off-cycle&kind=external");
    type(field("Name"), "off-cycle (external)");

    save();

    await waitFor(() =>
      expect(errorFor(field("Name"))).toBe(
        "There’s already an off-cycle external milestone set called Off-cycle (external)",
      ),
    );
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])("keeps the form with an error toast when %s", async (_case, server) => {
    renderAt("/milestones/new?frequency=weekly&kind=internal", data, {
      server,
    });
    await screen.findByRole("heading", { name: "Add a milestone set" });
    type(field("Name"), "Weekly with approval");
    addBefore();
    fillRow(0, "Approval", "1");

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Weekly with approval: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(location()).toBe("/milestones/new?frequency=weekly&kind=internal");
    expect(rowAt(0).name()).toHaveValue("Approval");
  });
});

describe("/milestones/:id/edit", () => {
  it("opens from Edit in the set's header, keeping the list's search", async () => {
    const id = await addMilestoneSet(owner, approvals);
    renderAt(`/milestones/${id}?q=weekly`, data);

    fireEvent.click(await screen.findByRole("link", { name: "Edit" }));

    expect(
      await screen.findByRole("heading", { name: "Edit Weekly approvals" }),
    ).toBeVisible();
    expect(location()).toBe(`/milestones/${id}/edit?q=weekly`);
  });

  it("is filled in, its Pay frequency and kind read-only", async () => {
    const id = await addMilestoneSet(owner, approvals);

    await openEdit(id);

    expect(field("Name")).toHaveValue("Weekly approvals");
    const set = within(form().getByRole("group", { name: "Milestone set" }));
    expect(set.queryByRole("combobox", { name: "Pay frequency" })).toBeNull();
    expect(set.queryByRole("radio")).toBeNull();
    expect(set.getByText("Weekly")).toBeVisible();
    expect(set.getByText("External")).toBeVisible();
    expect(
      set.getByText("A milestone set’s pay frequency and kind never change"),
    ).toBeVisible();
    expect(order()).toEqual(["Approval Before", "Pay date", "Payslips After"]);
    expect(rowAt(0).days()).toHaveValue("2");
    expect(rowAt(0).role()).toHaveTextContent("Payroll approval");
    expect(rowAt(0).party("Account")).toBeChecked();
    expect(rowAt(2).party("Payroll provider")).toBeChecked();
    expect(rowAt(2).party("Legal entity")).toBeChecked();
  });

  it("saves the Milestones as a new version, with a toast, keeping the search", async () => {
    const id = await addMilestoneSet(owner, approvals);
    await openEdit(id, "?q=weekly");

    fireEvent.click(rowAt(2).button("Move up"));
    save();

    expect(await screen.findByText("Saved Weekly approvals")).toBeVisible();
    await waitFor(() => expect(location()).toBe(`/milestones/${id}?q=weekly`));
    const page = await screen.findByRole("article");
    expect(await within(page).findByText("Version 2")).toBeVisible();
    expect(
      within(within(page).getByRole("list", { name: "Milestones" }))
        .getAllByRole("listitem")
        .map((item) => item.querySelector(".font-medium")!.textContent),
    ).toEqual(["Approval", "Payslips", "Pay date"]);
  });

  it("names the set already called that, but not the set itself", async () => {
    const id = await addMilestoneSet(owner, approvals);
    await openEdit(id);

    type(field("Name"), "Weekly (external)");
    save();

    await waitFor(() =>
      expect(errorFor(field("Name"))).toBe(
        "There’s already a weekly external milestone set called Weekly (external)",
      ),
    );

    type(field("Name"), "WEEKLY APPROVALS");
    save();

    expect(await screen.findByText("Saved WEEKLY APPROVALS")).toBeVisible();
  });

  it("keeps an Off-cycle milestone set's pool read-only, and its gaps to 31 days", async () => {
    const id = await addMilestoneSet(owner, {
      ...approvals,
      name: "Bonus approvals",
      frequency: null,
    });
    await openEdit(id);

    const set = within(form().getByRole("group", { name: "Milestone set" }));
    expect(set.getByText("Off-cycle")).toBeVisible();
    type(rowAt(0).days(), "32");
    save();

    await waitFor(() =>
      expect(errorFor(rowAt(0).days())).toBe(
        "Enter 0 to 31 days: no more than 31 days for an off-cycle",
      ),
    );
    type(rowAt(0).days(), "31");
    save();

    expect(await screen.findByText("Saved Bonus approvals")).toBeVisible();
  });

  it("shows an Archived set's page instead", async () => {
    const id = await addMilestoneSet(owner, { ...approvals, archived: true });

    renderAt(`/milestones/${id}/edit?q=weekly`, data);

    await waitFor(() => expect(location()).toBe(`/milestones/${id}?q=weekly`));
    expect(screen.queryByRole("link", { name: "Edit" })).toBeNull();
  });

  it.each(["01KJZZZZZZZZZZZZZZZZZZZZZZ", "not-an-id"])(
    "isn't found for %s",
    async (id) => {
      renderAt(`/milestones/${id}/edit`, data);

      expect(
        await screen.findByRole("heading", { name: "Milestone set not found" }),
      ).toBeVisible();
    },
  );

  it("goes to its page with an error toast if it was Archived meanwhile", async () => {
    const id = await addMilestoneSet(owner, approvals);
    await openEdit(id, "?q=weekly");
    type(field("Name"), "Renamed");
    await owner
      .updateTable("milestoneSets")
      .set({ archived: true })
      .where("id", "=", id)
      .execute();

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Weekly approvals: it was archived by someone else",
      ),
    ).toBeVisible();
    await waitFor(() => expect(location()).toBe(`/milestones/${id}?q=weekly`));
  });

  it("keeps the form with an error toast when the network fails", async () => {
    const id = await addMilestoneSet(owner, approvals);
    renderAt(`/milestones/${id}/edit`, data, { server: networkFailure });
    await screen.findByRole("heading", { name: "Edit Weekly approvals" });
    type(field("Name"), "Renamed");

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Renamed: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(field("Name")).toHaveValue("Renamed");
  });
});

describe("a saved set's Changes", () => {
  it("shows only the Milestones an edit changed, each with its gap then", async () => {
    const id = await addMilestoneSet(owner, approvals);
    await openEdit(id);
    fireEvent.click(rowAt(2).button("Move up"));
    save();
    await screen.findByText("Saved Weekly approvals");

    fireEvent.click(await screen.findByRole("link", { name: "Changes" }));

    const changes = await screen.findByRole("list", { name: "Changes" });
    const edited = within(changes.children[0] as HTMLElement);
    expect(edited.getByText("Edited")).toBeVisible();
    const [before, after] = edited.getAllByRole("list", {
      name: "Milestones",
    });
    expect(before).toHaveTextContent(
      /^Payslips · Legal entity, Payroll provider · 1 day after Pay date$/,
    );
    expect(after).toHaveTextContent(
      /^Payslips · Legal entity, Payroll provider · 1 day before Pay date$/,
    );
    expect(edited.getByText("Version 1 → Version 2")).toBeVisible();
  });

  it("shows the Operations team Party an edit ticked", async () => {
    const id = await addMilestoneSet(owner, approvals);
    await openEdit(id);
    fireEvent.click(rowAt(2).party("Operations team"));
    save();
    await screen.findByText("Saved Weekly approvals");

    fireEvent.click(await screen.findByRole("link", { name: "Changes" }));

    const changes = await screen.findByRole("list", { name: "Changes" });
    const edited = within(changes.children[0] as HTMLElement);
    const [before, after] = edited.getAllByRole("list", {
      name: "Milestones",
    });
    expect(before).toHaveTextContent(
      /^Payslips · Legal entity, Payroll provider · 1 day after Pay date$/,
    );
    expect(after).toHaveTextContent(
      /^Payslips · Legal entity, Payroll provider, Operations team · 1 day after Pay date$/,
    );
    expect(edited.getByText("Version 1 → Version 2")).toBeVisible();
  });
});
