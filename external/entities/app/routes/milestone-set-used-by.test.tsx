import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import type { PayGroupInput } from "../data/pay-group-input.server";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets";
import { recipherPayroll } from "../test/payroll-providers";
import { location, renderAt } from "../test/render";
import { ukPayrollTeam } from "../test/operations-teams.ts";

// The tests add Legal Entities, Pay groups and Milestone sets, and change
// which sets are the defaults, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** Leaves only the seeded sets, the seeded defaults still the defaults. */
afterEach(() => removeAddedMilestoneSets(owner));

/** A Fortnightly Pay group, which no seeded one is, following the default. */
const fortnightly: PayGroupInput = {
  name: "Fortnightly",
  frequency: "fortnightly",
  periodStart: "2026-01-05",
  rule: { kind: "last-day" },
  payrollProviderId: null,
  milestoneSetId: null,
};

/**
 * Adds an Internal Legal Entity in GB whose first Pay group is `firstPayGroup`,
 * giving their ids.
 */
async function addLegalEntity(
  legalName: string,
  firstPayGroup: Partial<PayGroupInput> = {},
) {
  const result = await data.addLegalEntity({
    belongsTo: "internal",
    legalName,
    country: "GB",
    region: null,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: { ...fortnightly, ...firstPayGroup },
  });
  if (!result.ok) throw new Error(result.failure);
  const [payGroup] = await data.listPayGroups(result.value.id);
  return { id: result.value.id, payGroup: payGroup!.id };
}

/** The Used by tab's list called `name`'s rows, by their text, once it shows. */
async function rowsOf(name: string) {
  const list = await screen.findByRole("list", { name });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.textContent);
}

describe("/milestones/:id, its Used by tab", () => {
  it("is the page's first tab, at its own address, keeping the query", async () => {
    const set = await addMilestoneSet(owner, {
      name: "Tabbed fortnightly",
      frequency: "fortnightly",
    });
    renderAt(`/milestones/${set}?q=tabbed`, data);

    const page = await screen.findByRole("article");
    const tabs = within(
      within(page).getByRole("navigation", { name: "Milestone set" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Used by",
      "Versions",
      "Changes",
    ]);
    expect(tabs[0]).toHaveAttribute("href", `/milestones/${set}?q=tabbed`);
    expect(tabs[0]).toHaveAttribute("aria-current", "page");
  });

  it("lists the open Pay groups that follow it as the default and those that name it, each with its Legal Entity, linking to its row", async () => {
    const set = await addMilestoneSet(owner, {
      name: "Used fortnightly",
      frequency: "fortnightly",
    });
    await data.makeMilestoneSetDefault(set);
    await addLegalEntity("Zeta Follows Ltd");
    const { id: alpha } = await addLegalEntity("Alpha Follows Ltd");
    const named = await data.addPayGroup(alpha, {
      ...fortnightly,
      name: "Contractors",
      milestoneSetId: set,
    });
    if (!named.ok) throw new Error(named.failure);
    renderAt(`/milestones/${set}?q=used`, data);

    expect(await rowsOf("Follow it as the default")).toEqual([
      "Fortnightly · Alpha Follows Ltd",
      "Fortnightly · Zeta Follows Ltd",
    ]);
    expect(await rowsOf("Name it")).toEqual([
      "Contractors · Alpha Follows Ltd",
    ]);
    const link = screen.getByRole("link", { name: "Contractors" });
    // Each section keeps only its own query.
    expect(link).toHaveAttribute(
      "href",
      `/entities/${alpha}#pay-group-${named.value.id}`,
    );
    fireEvent.click(link);
    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "Alpha Follows Ltd",
      }),
    ).toBeVisible();
    expect(location()).toBe(`/entities/${alpha}`);
  });

  it("has no followers once another set is the default", async () => {
    const set = await addMilestoneSet(owner, {
      name: "Was fortnightly",
      frequency: "fortnightly",
    });
    const next = await addMilestoneSet(owner, {
      name: "Next fortnightly",
      frequency: "fortnightly",
    });
    await data.makeMilestoneSetDefault(set);
    await addLegalEntity("Moved Ltd");
    await data.makeMilestoneSetDefault(next);
    renderAt(`/milestones/${set}`, data);

    expect(
      await screen.findByText("No pay group uses this milestone set yet."),
    ).toBeVisible();
  });

  /**
   * Adds a set that two Legal Entities' Fortnightly Pay groups name, one
   * Legal Entity Archived, and the other's second Pay group, also naming
   * it, Archived, giving its id.
   */
  async function setWithArchivedUsers(prefix: string) {
    const set = await addMilestoneSet(owner, {
      name: `${prefix} fortnightly`,
      frequency: "fortnightly",
    });
    const { id } = await addLegalEntity(`Open ${prefix} Ltd`, {
      milestoneSetId: set,
    });
    const { id: closed } = await addLegalEntity(`Closed ${prefix} Ltd`, {
      milestoneSetId: set,
    });
    await data.archiveLegalEntity(closed);
    const second = await data.addPayGroup(id, {
      ...fortnightly,
      name: "Second",
      milestoneSetId: set,
    });
    if (!second.ok) throw new Error(second.failure);
    await data.archivePayGroup(id, second.value.id);
    return set;
  }

  it("leaves Archived Pay groups, and those of Archived Legal Entities, out", async () => {
    const set = await setWithArchivedUsers("Hides");
    renderAt(`/milestones/${set}`, data);

    expect(await rowsOf("Name it")).toEqual(["Fortnightly · Open Hides Ltd"]);
    expect(
      screen.queryByRole("list", { name: "Follow it as the default" }),
    ).toBeNull();
  });

  it("shows them too, marked Archived, with the list's Show archived", async () => {
    const set = await setWithArchivedUsers("Shows");
    renderAt(`/milestones/${set}?archived`, data);

    expect(await rowsOf("Name it")).toEqual([
      "Fortnightly · Closed Shows LtdArchived",
      "Fortnightly · Open Shows Ltd",
      "Second · Open Shows LtdArchived",
    ]);
  });

  it("lists the open Supplementary cycles that name it, each with its Pay group and Legal Entity, linking to its row", async () => {
    const set = await addMilestoneSet(owner, {
      name: "Bonus quarterly",
      frequency: "quarterly",
    });
    const { id, payGroup } = await addLegalEntity("Bonus Pays Ltd");
    const cycleOf = async (name: string) => {
      const added = await data.addSupplementaryCycle(id, payGroup, {
        name,
        frequency: "quarterly",
        periodStart: "2026-01-01",
        rule: { kind: "last-day" },
        milestoneSetId: set,
      });
      if (!added.ok) throw new Error(added.failure);
      return added.value.id;
    };
    const quarterly = await cycleOf("Quarterly bonus");
    const old = await cycleOf("Old bonus");
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", old)
      .execute();
    renderAt(`/milestones/${set}`, data);

    expect(await rowsOf("Supplementary cycles naming it")).toEqual([
      "Quarterly bonus · Fortnightly · Bonus Pays Ltd",
    ]);
    expect(
      screen.getByRole("link", { name: "Quarterly bonus" }),
    ).toHaveAttribute(
      "href",
      `/entities/${id}/supplementary-cycles#supplementary-cycle-${quarterly}`,
    );
    expect(
      screen.queryByText("No pay group uses this milestone set yet."),
    ).toBeNull();
  });

  it("shows Archived Supplementary cycles too, marked Archived, with the list's Show archived", async () => {
    const set = await addMilestoneSet(owner, {
      name: "Archived bonus quarterly",
      frequency: "quarterly",
    });
    const { id, payGroup } = await addLegalEntity("Old Bonus Ltd");
    const added = await data.addSupplementaryCycle(id, payGroup, {
      name: "Old bonus",
      frequency: "quarterly",
      periodStart: "2026-01-01",
      rule: { kind: "last-day" },
      milestoneSetId: set,
    });
    if (!added.ok) throw new Error(added.failure);
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", added.value.id)
      .execute();
    renderAt(`/milestones/${set}?archived`, data);

    expect(await rowsOf("Supplementary cycles naming it")).toEqual([
      "Old bonus · Fortnightly · Old Bonus LtdArchived",
    ]);
  });

  it("lists the open Off-cycles that use it, each with its Pay group and Legal Entity, linking to its Schedules tab", async () => {
    const set = await addMilestoneSet(owner, {
      name: "Bonus off-cycle",
      frequency: null,
    });
    const { payGroup } = await addLegalEntity("Off-cycle Pays Ltd");
    const offCycleOf = async (name: string) => {
      const added = await data.addOffCycle(payGroup, {
        name,
        payDate: `${new Date().getUTCFullYear() + 1}-06-15`,
        milestoneSetId: set,
      });
      if (!added.ok) throw new Error(added.failure);
      return added.value.offCycle.id;
    };
    await offCycleOf("Retention payment");
    const old = await offCycleOf("Old payment");
    await owner
      .updateTable("offCycles")
      .set({ archived: true })
      .where("id", "=", old)
      .execute();
    renderAt(`/milestones/${set}`, data);

    expect(await rowsOf("Off-cycles using it")).toEqual([
      "Retention payment · Fortnightly · Off-cycle Pays Ltd",
    ]);
    expect(
      screen.getByRole("link", { name: "Retention payment" }),
    ).toHaveAttribute("href", `/schedules/${payGroup}`);
  });

  it("says when nothing uses it", async () => {
    const set = await addMilestoneSet(owner, {
      name: "Unused fortnightly",
      frequency: "fortnightly",
    });
    renderAt(`/milestones/${set}`, data);

    expect(
      await screen.findByText("No pay group uses this milestone set yet."),
    ).toBeVisible();
    expect(screen.queryByRole("list", { name: "Name it" })).toBeNull();
  });
});
