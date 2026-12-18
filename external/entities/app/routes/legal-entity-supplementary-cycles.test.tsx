import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { monthlyPayGroup } from "../test/pay-groups";
import { removeAddedMilestoneSets } from "../test/milestone-sets";
import { renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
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
