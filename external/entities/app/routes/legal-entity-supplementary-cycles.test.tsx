import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { monthlyPayGroup } from "../test/pay-groups";
import { removeAddedMilestoneSets } from "../test/milestone-sets";
import { location, renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules";

// The tests add Legal Entities and their Supplementary cycles, so they get
// their own database.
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

/** Acme Construction, an Account. */
const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";

/** A Payroll manager of Acme Construction, who isn't an Administrator. */
const payrollManager: Grants = {
  "app:entities": ["can_view"],
  [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
};

/**
 * Adds a Legal Entity of Acme's with two Pay groups, Monthly and Weekly,
 * the Monthly with two Supplementary cycles, "Quarterly bonus" and
 * "Annual bonus", and one Archived, "Old bonus". Their ids.
 */
async function addWithCycles() {
  const added = await addSchedulablePayGroup(owner, data, "GB");
  await owner
    .updateTable("legalEntities")
    .set({ accountId: acme })
    .where("id", "=", added.legalEntityId)
    .execute();
  const weekly = await data.addPayGroup(added.legalEntityId, {
    ...monthlyPayGroup,
    name: "Weekly",
    frequency: "weekly",
    periodStart: "2026-01-05",
  });
  if (!weekly.ok) throw new Error(weekly.failure);
  const quarterly = await addSupplementaryCycle(owner, data, added, {
    name: "Quarterly bonus",
    rule: { kind: "days-after-end", days: 25 },
    milestoneSetId: null,
  });
  await addSupplementaryCycle(owner, data, added, {
    name: "Annual bonus",
    frequency: "annually",
    periodStart: "2027-04-01",
    milestoneSetId: null,
  });
  const old = await addSupplementaryCycle(owner, data, added, {
    name: "Old bonus",
    milestoneSetId: null,
  });
  await owner
    .updateTable("supplementaryCycles")
    .set({ archived: true })
    .where("id", "=", old.cycleId)
    .execute();
  return { ...added, weeklyId: weekly.value.id, quarterly };
}

/** The tab's Pay groups, each with its cycles' lines, once they show. */
async function groups() {
  const list = await screen.findByRole("list", {
    name: "Supplementary cycles",
  });
  return within(list)
    .getAllByRole("listitem")
    .filter((item) => item.parentElement === list)
    .map((group) => [
      group.querySelector("h3")!.textContent,
      ...[...group.querySelectorAll("[data-cycle]")].map((cycle) =>
        [...cycle.querySelectorAll("[data-line]")]
          .map((line) => line.textContent)
          .join(" | "),
      ),
    ]);
}

describe("/entities/:id/supplementary-cycles", () => {
  it("is the tab after Pay groups", async () => {
    const { legalEntityId } = await addWithCycles();
    renderAt(`/entities/${legalEntityId}/supplementary-cycles?q=acme`, data);

    await groups();
    const tabs = within(
      screen.getByRole("navigation", { name: "Legal entity" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Pay groups",
      "Supplementary cycles",
      "Workers",
      "Holidays",
      "Changes",
    ]);
    expect(tabs[1]).toHaveAttribute(
      "href",
      `/entities/${legalEntityId}/supplementary-cycles?q=acme`,
    );
    expect(tabs[1]).toHaveAttribute("aria-current", "page");
  });

  it("lists each Pay group with its open cycles under it, by name: each one's pattern and Milestone set", async () => {
    const { legalEntityId } = await addWithCycles();
    renderAt(`/entities/${legalEntityId}/supplementary-cycles`, data);

    expect(await groups()).toEqual([
      [
        "Monthly",
        "Annual bonus | Annually from Thu 1 Apr 2027 · paid on the last day of the period | Milestone set: Annually (external)",
        "Quarterly bonus | Quarterly from Thu 1 Jan 2026 · paid 25 days after the period ends | Milestone set: Quarterly (external)",
      ],
      ["Weekly"],
    ]);
  });

  it("gives each Pay group and cycle the id links to it go to", async () => {
    const { legalEntityId, payGroupId, quarterly } = await addWithCycles();
    renderAt(`/entities/${legalEntityId}/supplementary-cycles`, data);

    await groups();
    expect(
      document.getElementById(`cycles-of-${payGroupId}`),
    ).toHaveTextContent(/^Monthly/);
    expect(
      document.getElementById(`supplementary-cycle-${quarterly.cycleId}`),
    ).toHaveTextContent(/^Quarterly bonus/);
  });

  it("gives an Administrator Add supplementary cycle on each open Pay group", async () => {
    const { legalEntityId, payGroupId, weeklyId } = await addWithCycles();
    await data.archivePayGroup(legalEntityId, weeklyId);
    renderAt(`/entities/${legalEntityId}/supplementary-cycles?q=acme`, data);

    await groups();
    const adds = screen.getAllByRole("link", {
      name: "Add supplementary cycle",
    });
    expect(adds).toHaveLength(1);
    expect(adds[0]).toHaveAttribute(
      "href",
      `/entities/${legalEntityId}/pay-groups/${payGroupId}/supplementary-cycles/new?q=acme`,
    );
  });

  it("shows whoever sees the Pay groups the cycles, with no Add", async () => {
    const { legalEntityId } = await addWithCycles();
    renderAt(`/entities/${legalEntityId}/supplementary-cycles`, data, {
      grants: payrollManager,
    });

    expect(await groups()).toHaveLength(2);
    expect(
      screen.queryByRole("link", { name: "Add supplementary cycle" }),
    ).not.toBeInTheDocument();
  });

  it("shows an Archived Legal Entity's cycles with no Add", async () => {
    const { legalEntityId } = await addWithCycles();
    await data.archiveLegalEntity(legalEntityId);
    renderAt(`/entities/${legalEntityId}/supplementary-cycles`, data);

    expect(await groups()).toHaveLength(2);
    expect(
      screen.queryByRole("link", { name: "Add supplementary cycle" }),
    ).not.toBeInTheDocument();
  });
});

/** The cycle `name`'s row on the tab, once it shows. */
async function cycleRow(name: string) {
  await groups();
  const found = [...document.querySelectorAll("[data-cycle]")].find(
    (cycle) => cycle.querySelector("[data-line]")!.textContent === name,
  );
  if (!found) throw new Error(`No row for ${name}`);
  return found as HTMLElement;
}

/** The cycle `name`'s action `action`, from its row's menu. */
async function cycleAction(name: string, action: "Archive" | "Restore") {
  fireEvent.keyDown(
    within(await cycleRow(name)).getByRole("button", {
      name: `Actions for ${name}`,
    }),
    { key: "Enter" },
  );
  return within(await screen.findByRole("menu")).getByRole("menuitem", {
    name: action,
  });
}

/** Turns the tab's Show archived on. */
async function showArchived() {
  await groups();
  fireEvent.click(screen.getByRole("switch", { name: "Show archived" }));
}

describe("Show archived", () => {
  it("shows the Archived cycles, marked Archived, hidden at first", async () => {
    const { legalEntityId } = await addWithCycles();
    renderAt(`/entities/${legalEntityId}/supplementary-cycles`, data);
    expect((await groups())[0]).toHaveLength(3);

    await showArchived();

    const [monthly] = await groups();
    expect(monthly!.slice(1).map((line) => line!.split(" | ")[0])).toEqual([
      "Annual bonus",
      "Quarterly bonus",
      "Old bonus",
    ]);
    expect(
      within(await cycleRow("Old bonus")).getByText("Archived"),
    ).toBeInTheDocument();
    expect(
      within(await cycleRow("Annual bonus")).queryByText("Archived"),
    ).toBeNull();
  });
});

describe("Show archived, on the last Add line", () => {
  it("sits on the same line as the last Pay group's Add supplementary cycle", async () => {
    const { legalEntityId, weeklyId } = await addWithCycles();
    renderAt(`/entities/${legalEntityId}/supplementary-cycles`, data);

    await groups();
    const toggle = screen.getByRole("switch", { name: "Show archived" });
    const line = toggle.closest("label")!.parentElement!;
    expect(
      within(line).getByRole("link", { name: "Add supplementary cycle" }),
    ).toHaveAttribute(
      "href",
      expect.stringContaining(`/pay-groups/${weeklyId}/`),
    );
  });

  it("still shows, on its own line, when the last Pay group has no Add", async () => {
    const { legalEntityId } = await addWithCycles();
    await data.archiveLegalEntity(legalEntityId);
    renderAt(`/entities/${legalEntityId}/supplementary-cycles`, data);

    await groups();
    expect(
      screen.getByRole("switch", { name: "Show archived" }),
    ).toBeInTheDocument();
  });

  it("is on at first when the link that opened the tab goes to an Archived cycle", async () => {
    const { legalEntityId, payGroupId } = await addWithCycles();
    const old = await owner
      .selectFrom("supplementaryCycles")
      .select("id")
      .where("payGroupId", "=", payGroupId)
      .where("name", "=", "Old bonus")
      .executeTakeFirstOrThrow();
    renderAt(
      `/entities/${legalEntityId}/supplementary-cycles#supplementary-cycle-${old.id}`,
      data,
    );

    expect(await cycleRow("Old bonus")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Show archived" })).toBeChecked();
  });
});

/** The menu items of the cycle `name`'s actions, once it opens. */
async function menuOf(name: string) {
  fireEvent.keyDown(
    within(await cycleRow(name)).getByRole("button", {
      name: `Actions for ${name}`,
    }),
    { key: "Enter" },
  );
  return within(await screen.findByRole("menu")).getAllByRole("menuitem");
}

describe("a cycle's actions menu", () => {
  it("holds Edit, View schedules and Generate schedules on an open cycle, then Archive, with no other button on the row", async () => {
    const { legalEntityId, payGroupId, quarterly } = await addWithCycles();
    renderAt(`/entities/${legalEntityId}/supplementary-cycles?q=acme`, data);

    const row = await cycleRow("Quarterly bonus");
    expect(within(row).getAllByRole("button")).toHaveLength(1);
    expect(within(row).queryByRole("link", { name: /^Edit/ })).toBeNull();
    const items = await menuOf("Quarterly bonus");
    expect(items.map((item) => item.textContent)).toEqual([
      "Edit",
      "View schedules",
      "Generate schedules",
      "Archive",
    ]);
    expect(items[0]).toHaveAttribute(
      "href",
      `/entities/${legalEntityId}/pay-groups/${payGroupId}/supplementary-cycles/${quarterly.cycleId}/edit?q=acme`,
    );
    expect(items[1]).toHaveAttribute("href", `/schedules/${payGroupId}`);
    expect(items[2]).toHaveAttribute(
      "href",
      `/schedules/generate?payGroup=${payGroupId}&cycle=${quarterly.cycleId}`,
    );
  });

  it("holds View schedules, then Restore, on an Archived cycle", async () => {
    const { legalEntityId } = await addWithCycles();
    renderAt(`/entities/${legalEntityId}/supplementary-cycles`, data);
    await showArchived();

    const items = await menuOf("Old bonus");
    expect(items.map((item) => item.textContent)).toEqual([
      "View schedules",
      "Restore",
    ]);
  });
});

describe("archiving and restoring a cycle", () => {
  beforeEach(() => {
    // Friday 11 December 2026, in Oct – Dec 2026.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A Pay group in `country` with "Bonus", a Quarterly cycle with two Drafts. */
  async function withDrafts(country: "FI" | "EE" | "LV" | "IE") {
    const added = await addSchedulablePayGroup(owner, data, country);
    await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
    const { cycle, cycleId } = await addSupplementaryCycle(owner, data, added, {
      name: "Bonus",
      milestoneSetId: null,
    });
    await data.generateSchedules(cycle, {
      from: "2026-10-01",
      to: "2027-01-01",
    });
    return { ...added, cycle, cycleId };
  }

  it("asks first, saying it discards its Drafts, then leaves the default view, read-only under Show archived", async () => {
    const { legalEntityId, cycle } = await withDrafts("FI");
    renderAt(`/entities/${legalEntityId}/supplementary-cycles?q=fi`, data);

    fireEvent.click(await cycleAction("Bonus", "Archive"));
    const dialog = await screen.findByRole("dialog", {
      name: "Archive Bonus?",
    });
    expect(dialog).toHaveTextContent(
      "It discards its 2 draft schedules, which restoring won’t bring back.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Archive" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Archived Bonus",
    );
    await waitFor(async () => expect((await groups())[0]).toEqual(["Monthly"]));
    expect(location()).toBe(
      `/entities/${legalEntityId}/supplementary-cycles?q=fi`,
    );
    expect(
      (await data.listCycleSchedules(cycle)).filter(({ draft }) => draft),
    ).toEqual([]);
    await showArchived();
    expect(
      within(await cycleRow("Bonus")).getByText("Archived"),
    ).toBeInTheDocument();
  });

  it("says nothing of Drafts when the cycle has none", async () => {
    const { legalEntityId, payGroupId } = await withDrafts("EE");
    await addSupplementaryCycle(
      owner,
      data,
      { legalEntityId, payGroupId },
      { name: "Empty", milestoneSetId: null },
    );
    renderAt(`/entities/${legalEntityId}/supplementary-cycles`, data);

    fireEvent.click(await cycleAction("Empty", "Archive"));
    expect(
      await screen.findByRole("dialog", { name: "Archive Empty?" }),
    ).not.toHaveTextContent("draft");
  });

  it("restores it without asking, with no Drafts back", async () => {
    const { legalEntityId, payGroupId, cycle, cycleId } =
      await withDrafts("LV");
    await data.archiveSupplementaryCycle(legalEntityId, payGroupId, cycleId);
    renderAt(`/entities/${legalEntityId}/supplementary-cycles`, data);
    await showArchived();

    fireEvent.click(await cycleAction("Bonus", "Restore"));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Restored Bonus",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(async () =>
      expect(
        within(await cycleRow("Bonus")).queryByText("Archived"),
      ).toBeNull(),
    );
    expect(
      (await data.listCycleSchedules(cycle)).filter(({ draft }) => draft),
    ).toEqual([]);
  });

  it("refuses Restore once the Pay group is Archived, showing it as it is", async () => {
    const { legalEntityId, payGroupId, cycleId, milestoneSetId } =
      await withDrafts("IE");
    await data.addPayGroup(legalEntityId, {
      ...monthlyPayGroup,
      name: "Second",
      milestoneSetId,
    });
    await data.archiveSupplementaryCycle(legalEntityId, payGroupId, cycleId);
    renderAt(`/entities/${legalEntityId}/supplementary-cycles`, data);
    await showArchived();
    // Archived by someone else since the page loaded.
    await data.archivePayGroup(legalEntityId, payGroupId);

    fireEvent.click(await cycleAction("Bonus", "Restore"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t restore Bonus: its pay group is archived",
    );
    await waitFor(async () =>
      expect(
        within(await cycleRow("Bonus")).queryByRole("button", {
          name: "Actions for Bonus",
        }),
      ).toBeNull(),
    );
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("gives no actions to whoever isn't an Administrator, nor on an Archived Pay group", async () => {
    const { legalEntityId, weeklyId } = await addWithCycles();
    renderAt(`/entities/${legalEntityId}/supplementary-cycles`, data, {
      grants: payrollManager,
    });
    await cycleRow("Annual bonus");
    expect(screen.queryByRole("button", { name: /^Actions for/ })).toBeNull();

    await data.archivePayGroup(legalEntityId, weeklyId);
    const archived = await addWithCycles();
    await data.addPayGroup(archived.legalEntityId, {
      ...monthlyPayGroup,
      name: "Other",
    });
    await data.archivePayGroup(archived.legalEntityId, archived.payGroupId);
    renderAt(`/entities/${archived.legalEntityId}/supplementary-cycles`, data);
    await cycleRow("Annual bonus");
    expect(screen.queryByRole("button", { name: /^Actions for/ })).toBeNull();
  });
});
