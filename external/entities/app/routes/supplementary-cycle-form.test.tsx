import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { pickDate } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets";
import { monthlyPayGroup } from "../test/pay-groups";
import { location, renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
} from "../test/schedules";
import { networkFailure } from "../test/server-action";

// The tests add Supplementary cycles, so they get their own database. Each
// case adds its own Legal Entity.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

afterEach(async () => {
  await removeAddedMilestoneSets(owner);
});

const form = () =>
  within(screen.getByRole("region", { name: "Selected legal entity" }));
const field = (label: string) => form().getByLabelText(label);

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

/** Opens the select labelled `label`. */
async function open(label: string) {
  fireEvent.click(field(label));
  fireEvent.keyDown(field(label), { key: "Enter" });
  return screen.findByRole("listbox");
}

/** Picks `option` from the select labelled `label`. */
async function choose(label: string, option: string) {
  await open(label);
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

/** The options the select labelled `label` offers, closing it again. */
async function options(label: string) {
  const listbox = await open(label);
  const offered = within(listbox)
    .getAllByRole("option")
    .map((option) => option.textContent);
  fireEvent.keyDown(listbox, { key: "Escape" });
  return offered;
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

/** Add supplementary cycle's address, for the Pay group `added`. */
const addAt = (
  { legalEntityId, payGroupId }: { legalEntityId: string; payGroupId: string },
  search = "",
) =>
  `/entities/${legalEntityId}/pay-groups/${payGroupId}/supplementary-cycles/new${search}`;

/** Opens Add supplementary cycle for `added`, once its heading shows. */
async function openAdd(
  added: { legalEntityId: string; payGroupId: string },
  search = "",
) {
  renderAt(addAt(added, search), data);
  await screen.findByRole("heading", {
    name: "Add a supplementary cycle to Monthly",
  });
}

/** Fills in a Quarterly cycle from 1 January 2027, paid on its last day. */
async function fillQuarterly(name: string) {
  type("Name", name);
  await choose("Pay frequency", "Quarterly");
  await pickDate(field("Period start"), "2027-01-01");
  await choose("Pay date rule", "On the last day of the period");
}

describe("/entities/:id/pay-groups/:payGroupId/supplementary-cycles/new", () => {
  it("opens from Add supplementary cycle, in place of the Legal Entity's page, keeping the list's search", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    renderAt(
      `/entities/${added.legalEntityId}/supplementary-cycles?q=payroll`,
      data,
    );

    fireEvent.click(
      await screen.findByRole("link", { name: "Add supplementary cycle" }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Add a supplementary cycle to Monthly",
      }),
    ).toBeVisible();
    expect(location()).toBe(addAt(added, "?q=payroll"));
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("asks for a name, Pay frequency, Period start, Pay date rule and Milestone set, saying the Pay group's Parties pay it", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    await openAdd(added);

    expect(field("Name")).toHaveValue("");
    expect(await options("Pay frequency")).toEqual([
      "Weekly",
      "Fortnightly",
      "Four-weekly",
      "Semi-monthly",
      "Monthly",
      "Quarterly",
      "Half-yearly",
      "Annually",
    ]);
    expect(form().queryByLabelText("Payroll provider")).toBeNull();
    expect(
      form().getByText(
        "Paid by Monthly’s parties: its legal entity, account, payroll provider and operations team, on their working days",
      ),
    ).toBeVisible();
  });

  it("offers the chosen frequency's Milestone sets of the Pay group's kind, or the default", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    await addMilestoneSet(owner, {
      name: "Bonus workflow",
      frequency: "quarterly",
    });
    await addMilestoneSet(owner, {
      name: "Monthly workflow",
      frequency: "monthly",
    });
    await addMilestoneSet(owner, {
      name: "Their bonus workflow",
      frequency: "quarterly",
      kind: "external",
    });
    await addMilestoneSet(owner, {
      name: "Old bonus workflow",
      frequency: "quarterly",
      archived: true,
    });
    await openAdd(added);

    await choose("Pay frequency", "Quarterly");

    expect(await options("Milestone set")).toEqual([
      "Default (Quarterly (internal))",
      "Bonus workflow",
      "Quarterly (internal)",
    ]);
  });

  it("adds it, going to the Supplementary cycles tab with a toast, keeping the search, with its Added Change", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    await openAdd(added, "?q=payroll");

    await fillQuarterly("Quarterly bonus");
    save();

    expect(await screen.findByText("Added Quarterly bonus")).toBeVisible();
    await waitFor(() =>
      expect(location()).toBe(
        `/entities/${added.legalEntityId}/supplementary-cycles?q=payroll`,
      ),
    );
    const list = await screen.findByRole("list", {
      name: "Supplementary cycles",
    });
    expect(list).toHaveTextContent(
      "Quarterly bonusQuarterly from Fri 1 Jan 2027 · paid on the last day of the period",
    );

    fireEvent.click(screen.getByRole("link", { name: "Changes" }));
    const [change] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(change).toHaveTextContent(
      /Supplementary cycle Quarterly bonus, of Monthly/,
    );
    expect(change).toHaveTextContent(/Added/);
  });

  it("refuses a Quarterly Period start that isn't the 1st of a month", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    await openAdd(added);

    await fillQuarterly("Quarterly bonus");
    await pickDate(field("Period start"), "2027-01-02");
    save();

    expect(await errorFor("Period start")).toBe(
      "Choose the 1st of a month: a quarterly pay period starts on one",
    );
  });

  it("says when another of the Pay group's cycles has the name, ignoring case, Archived ones included", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    const { cycleId } = await addSupplementaryCycle(owner, data, added, {
      name: "Quarterly bonus",
    });
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", cycleId)
      .execute();
    await openAdd(added);

    await fillQuarterly("QUARTERLY BONUS");
    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        "Monthly already has a cycle called Quarterly bonus (archived)",
      ),
    );
    expect(field("Name")).toHaveValue("QUARTERLY BONUS");
  });

  it("comes back at the name when another cycle took it since the form opened", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    await openAdd(added);
    await fillQuarterly("Quarterly bonus");
    await addSupplementaryCycle(owner, data, added, {
      name: "quarterly bonus",
    });

    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        "Monthly already has a cycle called quarterly bonus",
      ),
    );
  });

  it("says at the Milestone set when it was Archived since the form opened", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    const set = await addMilestoneSet(owner, {
      name: `Bonus workflow ${newId()}`,
      frequency: "quarterly",
    });
    await openAdd(added);
    await fillQuarterly("Quarterly bonus");
    await choose("Milestone set", (await data.findMilestoneSet(set))!.name);
    await owner
      .updateTable("milestoneSets")
      .set({ archived: true })
      .where("id", "=", set)
      .execute();

    save();

    await waitFor(() =>
      expect(errorFor("Milestone set")).toBe(
        "That milestone set is archived now",
      ),
    );
  });

  it("goes to the Supplementary cycles tab of an Archived Pay group, keeping the search", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    const other = await data.addPayGroup(added.legalEntityId, {
      ...monthlyPayGroup,
      name: "Other",
    });
    if (!other.ok) throw new Error(other.failure);
    await data.archivePayGroup(added.legalEntityId, added.payGroupId);
    renderAt(addAt(added, "?q=payroll"), data);

    await screen.findByRole("list", { name: "Supplementary cycles" });
    expect(location()).toBe(
      `/entities/${added.legalEntityId}/supplementary-cycles?q=payroll`,
    );
  });

  it("goes to the Legal Entity's page with an error toast if its Pay group was Archived meanwhile", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    await data.addPayGroup(added.legalEntityId, {
      ...monthlyPayGroup,
      name: "Other",
    });
    await openAdd(added);
    await fillQuarterly("Quarterly bonus");
    await data.archivePayGroup(added.legalEntityId, added.payGroupId);

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Monthly: it was archived by someone else",
      ),
    ).toBeVisible();
  });

  it("isn't found for an unknown Pay group, or another Legal Entity's", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    const other = await addSchedulablePayGroup(owner, data, "GB");
    renderAt(
      addAt({
        legalEntityId: added.legalEntityId,
        payGroupId: other.payGroupId,
      }),
      data,
    );

    expect(
      await screen.findByRole("heading", { name: "Legal entity not found" }),
    ).toBeVisible();
  });

  it("keeps the form with an error toast when the network fails", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    renderAt(addAt(added), data, { server: networkFailure });
    await screen.findByRole("heading", {
      name: "Add a supplementary cycle to Monthly",
    });
    await fillQuarterly("Quarterly bonus");

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Quarterly bonus: something went wrong. Try again.",
      ),
    ).toBeVisible();
    expect(field("Name")).toHaveValue("Quarterly bonus");
  });
});
