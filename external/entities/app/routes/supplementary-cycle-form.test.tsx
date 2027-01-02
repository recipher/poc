import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { networkFailure } from "@poc/ui/react-router.testing";
import { pickDate } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Country } from "@poc/ui/lib/countries";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import type { SupplementaryCycleKey } from "../lib/schedules/schedule-keys";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets";
import { monthlyPayGroup } from "../test/pay-groups";
import { location, renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules";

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
  within(screen.getByRole("region", { name: "Selected Legal Entity" }));
const field = (label: string) => form().getByLabelText(label);

function type(label: string, value: string) {
  fireEvent.change(field(label), { target: { value } });
}

async function open(label: string) {
  fireEvent.click(field(label));
  fireEvent.keyDown(field(label), { key: "Enter" });
  return screen.findByRole("listbox");
}

async function choose(label: string, option: string) {
  await open(label);
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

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

/** Its error or help, which follows a date picker's own value. */
function describedBy(control: HTMLElement) {
  const ids = control.getAttribute("aria-describedby")!.split(" ");
  return document.getElementById(ids.at(-1)!)?.textContent;
}

function errorFor(label: string) {
  const control = field(label);
  expect(control).toHaveAttribute("aria-invalid", "true");
  return describedBy(control);
}

const addAt = (
  { legalEntityId, payGroupId }: { legalEntityId: string; payGroupId: string },
  search = "",
) =>
  `/entities/${legalEntityId}/pay-groups/${payGroupId}/supplementary-cycles/new${search}`;

async function openAdd(
  added: { legalEntityId: string; payGroupId: string },
  search = "",
) {
  renderAt(addAt(added, search), data);
  await screen.findByRole("heading", {
    name: "Add a Supplementary cycle to Monthly",
  });
}

async function fillQuarterly(name: string) {
  type("Name", name);
  await choose("Pay frequency", "Quarterly");
  await pickDate(field("Period start"), "2027-01-01");
  await choose("Pay date rule", "On the last day of the period");
}

describe("/entities/:id/pay-groups/:payGroupId/supplementary-cycles/new", () => {
  it("opens from Add Supplementary cycle, in place of the Legal Entity's page, keeping the list's search", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    renderAt(
      `/entities/${added.legalEntityId}/supplementary-cycles?q=payroll`,
      data,
    );

    fireEvent.click(
      await screen.findByRole("link", { name: "Add Supplementary cycle" }),
    );

    expect(
      await screen.findByRole("heading", {
        name: "Add a Supplementary cycle to Monthly",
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
        "Paid by Monthly’s Parties: its Legal Entity, Account, Payroll provider and Operations team, on their Working days",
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
      "Choose the 1st of a month: a quarterly Pay period starts on one",
    );
  });

  it("says when another of the Pay group's Cycles has the name, ignoring case, Archived ones included", async () => {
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
        "Monthly already has a Cycle or Off-cycle called Quarterly bonus (Archived)",
      ),
    );
    expect(field("Name")).toHaveValue("QUARTERLY BONUS");
  });

  it("comes back at the name when another Cycle took it since the form opened", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    await openAdd(added);
    await fillQuarterly("Quarterly bonus");
    await addSupplementaryCycle(owner, data, added, {
      name: "quarterly bonus",
    });

    save();

    await waitFor(() =>
      expect(errorFor("Name")).toBe(
        "Monthly already has a Cycle or Off-cycle called quarterly bonus",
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
        "That Milestone set is Archived now",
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
        "Couldn’t save Monthly: it was Archived by someone else",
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
      await screen.findByRole("heading", { name: "Legal Entity not found" }),
    ).toBeVisible();
  });

  it("keeps the form with an error toast when the network fails", async () => {
    const added = await addSchedulablePayGroup(owner, data, "GB");
    renderAt(addAt(added), data, { server: networkFailure });
    await screen.findByRole("heading", {
      name: "Add a Supplementary cycle to Monthly",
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

describe("/entities/:id/pay-groups/:payGroupId/supplementary-cycles/:cycleId/edit", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  });
  // Before the file's, as its Milestone sets go only once no Schedule
  // stands on them.
  afterEach(async () => {
    vi.useRealTimers();
    await owner.deleteFrom("schedules").execute();
    await owner.deleteFrom("generations").execute();
  });

  async function makeOctoberLive(cycle: SupplementaryCycleKey) {
    await owner
      .updateTable("schedules")
      .set({
        state: "live",
        number: 1,
        approvedAt: new Date(),
        approvedBy: { id: "auth0|alice", name: "Alice", email: "" },
      })
      .where("supplementaryCycleId", "=", cycle.supplementaryCycleId)
      .where("periodFirstDay", "=", "2026-10-01")
      .execute();
  }

  async function withSchedules(country: Country, live: boolean) {
    const added = await addSchedulablePayGroup(owner, data, country);
    await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
    const cycle = await addSupplementaryCycle(owner, data, added, {
      name: "Bonus",
    });
    await data.generateSchedules(cycle.cycle, {
      from: "2026-10-01",
      to: "2027-01-01",
    });
    if (live) await makeOctoberLive(cycle.cycle);
    return { ...added, ...cycle };
  }

  const editAt = (
    ids: { legalEntityId: string; payGroupId: string; cycleId: string },
    search = "",
  ) =>
    `/entities/${ids.legalEntityId}/pay-groups/${ids.payGroupId}/supplementary-cycles/${ids.cycleId}/edit${search}`;

  async function openEdit(
    ids: { legalEntityId: string; payGroupId: string; cycleId: string },
    search = "",
  ) {
    renderAt(editAt(ids, search), data);
    await screen.findByRole("heading", { name: "Edit Bonus" });
  }

  const helpFor = (label: string) => describedBy(field(label));

  it("opens from the Cycle's menu's Edit, in place of the Legal Entity's page, filled in, keeping the list's search", async () => {
    const ids = await withSchedules("GB", false);
    renderAt(
      `/entities/${ids.legalEntityId}/supplementary-cycles?q=payroll`,
      data,
    );

    fireEvent.keyDown(
      await screen.findByRole("button", { name: "Actions for Bonus" }),
      { key: "Enter" },
    );
    fireEvent.click(
      within(await screen.findByRole("menu")).getByRole("menuitem", {
        name: "Edit",
      }),
    );

    expect(
      await screen.findByRole("heading", { name: "Edit Bonus" }),
    ).toBeVisible();
    expect(location()).toBe(editAt(ids, "?q=payroll"));
    expect(screen.queryByRole("article")).toBeNull();
    expect(field("Name")).toHaveValue("Bonus");
    expect(field("Pay frequency")).toHaveTextContent("Quarterly");
    expect(field("Period start")).toHaveTextContent("1 Jan 2026");
  });

  it("shows the Pay frequency and Period start read-only once the Cycle has a Live Schedule, saying why", async () => {
    await openEdit(await withSchedules("LT", true));

    expect(field("Pay frequency")).toHaveValue("Quarterly");
    expect(field("Pay frequency")).toHaveAttribute("readonly");
    expect(field("Period start")).toHaveAttribute("readonly");
    expect(helpFor("Pay frequency")).toBe(
      "Fixed: this Cycle has Live Schedules",
    );
    expect(helpFor("Pay date rule")).toBe(
      "Live Schedules keep their dates: generate again to apply a change",
    );
  });

  it("refuses a new Period start on the server once Live", async () => {
    const ids = await withSchedules("LV", true);
    await openEdit(ids);
    form()
      .getByRole("button", { name: /^Save/ })
      .closest("form")!
      .querySelector<HTMLInputElement>('input[name="periodStart"]')!.value =
      "2026-02-01";

    save();

    await waitFor(() =>
      expect(errorFor("Period start")).toBe(
        "Fixed: this Cycle has Live Schedules",
      ),
    );
    expect(
      await data.findSupplementaryCycle(
        ids.legalEntityId,
        ids.payGroupId,
        ids.cycleId,
      ),
    ).toMatchObject({ periodStart: "2026-01-01" });
  });

  it("warns that a new Pay frequency or Period start discards the Cycle's Drafts, when none is Live", async () => {
    await openEdit(await withSchedules("EE", false));

    expect(field("Pay frequency")).not.toHaveAttribute("readonly");
    expect(helpFor("Pay frequency")).toBe(
      "Changing this discards 2 Draft Schedules",
    );
    expect(helpFor("Period start")).toBe(
      "Changing this discards 2 Draft Schedules",
    );
  });

  it("saves it, discarding the Drafts, going to the Supplementary cycles tab with a toast, keeping the search", async () => {
    const ids = await withSchedules("HU", false);
    await openEdit(ids, "?q=payroll");

    await pickDate(field("Period start"), "2026-02-01");
    save();

    expect(await screen.findByText("Saved Bonus")).toBeVisible();
    await waitFor(() =>
      expect(location()).toBe(
        `/entities/${ids.legalEntityId}/supplementary-cycles?q=payroll`,
      ),
    );
    expect(
      await screen.findByRole("list", { name: "Supplementary cycles" }),
    ).toHaveTextContent("Quarterly from Sun 1 Feb 2026");
    expect(
      (await data.listCycleSchedules(ids.cycle)).filter(({ draft }) => draft),
    ).toEqual([]);
  });

  it("says at the field when an approval overtook the save", async () => {
    const ids = await withSchedules("HR", false);
    await openEdit(ids);
    await pickDate(field("Period start"), "2026-02-01");
    await makeOctoberLive(ids.cycle);

    save();

    await waitFor(() =>
      expect(errorFor("Period start")).toBe(
        "Fixed: this Cycle has Live Schedules now",
      ),
    );
    expect(
      (await data.listCycleSchedules(ids.cycle)).filter(({ draft }) => draft),
    ).toHaveLength(1);
  });

  it("goes to the Supplementary cycles tab of an Archived Cycle, keeping the search", async () => {
    const ids = await withSchedules("SI", false);
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", ids.cycleId)
      .execute();
    renderAt(editAt(ids, "?q=payroll"), data);

    await screen.findByRole("list", { name: "Supplementary cycles" });
    expect(location()).toBe(
      `/entities/${ids.legalEntityId}/supplementary-cycles?q=payroll`,
    );
  });

  it("goes to the Supplementary cycles tab with an error toast if the Cycle was Archived meanwhile", async () => {
    const ids = await withSchedules("SK", false);
    await openEdit(ids);
    type("Name", "Quarterly bonus");
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", ids.cycleId)
      .execute();

    save();

    expect(
      await screen.findByText(
        "Couldn’t save Bonus: it was Archived by someone else",
      ),
    ).toBeVisible();
  });

  it("isn't found for an unknown Cycle, or another Pay group's", async () => {
    const ids = await withSchedules("CZ", false);
    const other = await addSchedulablePayGroup(owner, data, "CZ");
    renderAt(editAt({ ...other, cycleId: ids.cycleId }), data);

    expect(
      await screen.findByRole("heading", { name: "Legal Entity not found" }),
    ).toBeVisible();
  });
});
