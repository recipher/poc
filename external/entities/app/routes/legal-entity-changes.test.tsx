import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { addChange } from "@poc/history";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { up as backfillPayGroups } from "../../db/migrations/2026121005_backfill_pay_groups.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import {
  payGroupChangeFields,
  payDateStructureColumnsOf,
} from "../data/pay-groups.server";
import type { PayDateStructure } from "../lib/pay-groups";
import { location, renderAt } from "../test/render";
import { monthlyPayGroup } from "../test/pay-groups";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { ukPayrollTeam } from "../test/operations-teams.ts";

// The tests add Legal Entities and rename an Account, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

const brightside = "01KHA4R700G65WGGBC6TEJW7C0";

/** Adds a Legal Entity, returning its id. */
async function add(
  belongsTo: string,
  legalName: string,
  registrationNumber: string | null = null,
) {
  const added = await data.addLegalEntity({
    belongsTo,
    legalName,
    country: "FR",
    region: null,
    registrationNumber,
    payrollProviderId: recipherPayroll,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: monthlyPayGroup,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

/**
 * Gives the Legal Entity `legalEntityId` a Pay group on `structure`, with
 * its Added Change by Alice, returning its id.
 */
async function addPayGroup(
  legalEntityId: string,
  name: string,
  structure: PayDateStructure,
) {
  const id = newId();
  await owner
    .insertInto("payGroups")
    .values({
      id,
      legalEntityId,
      name,
      ...payDateStructureColumnsOf(structure),
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  await addChange(owner, {
    record: "pay-group",
    kind: "added",
    by: alice,
    before: null,
    after: payGroupChangeFields({
      id,
      version: 1,
      legalEntityId,
      name,
      ...structure,
      payrollProviderId: null,
      milestoneSetId: null,
      milestoneSet: "Default",
      archived: false,
    }),
  });
  return id;
}

/** The Changes the tab lists, once they show. */
async function changes() {
  return within(
    await screen.findByRole("list", { name: "Changes" }),
  ).getAllByRole("listitem");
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

describe("/entities/:id/changes, its Changes", () => {
  it("is the page's last tab, at its own address, keeping the list's search", async () => {
    const id = await add("internal", "Recipher SAS");
    renderAt(`/entities/${id}/changes?q=recipher`, data);

    expect(await changes()).toHaveLength(2);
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
    expect(tabs[4]).toHaveAttribute(
      "href",
      `/entities/${id}/changes?q=recipher`,
    );
    expect(tabs[4]).toHaveAttribute("aria-current", "page");
    expect(tabs[0]).not.toHaveAttribute("aria-current");
  });

  it("is the same tab with a trailing slash", async () => {
    const id = await add("internal", "Slashed SAS");
    renderAt(`/entities/${id}/changes/`, data);

    expect(await changes()).toHaveLength(2);
    expect(
      within(
        screen.getByRole("navigation", { name: "Legal entity" }),
      ).getByRole("link", { name: "Changes" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("is not found for an unknown Legal Entity", async () => {
    renderAt("/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZZZ/changes", data);

    expect(
      await screen.findByRole("heading", { name: /not found/i }),
    ).toBeVisible();
  });

  it("shows the Added Change, by whom, with every field and Internal", async () => {
    const id = await add("internal", "Recipher SAS", "RCS 123");
    renderAt(`/entities/${id}/changes`, data);

    const added = (await changes()).at(-1);
    expect(added).toHaveTextContent(/^Added\s*Alice/);
    expect(fieldsOf(added!)).toEqual({
      "Belongs to": "Internal",
      "Legal name": "Recipher SAS",
      Country: "France",
      Region: "—",
      "Payroll provider": "Recipher Payroll",
      "Operations team": "UK Payroll Team",
      "Registration number": "RCS 123",
      Archived: "No",
    });
  });

  it("names the Account it belongs to by its current name, and a blank number None", async () => {
    const id = await add(brightside, "Brightside SAS");
    await owner
      .updateTable("accountCopies")
      .set({ name: "Brightside Living" })
      .where("id", "=", brightside)
      .execute();
    renderAt(`/entities/${id}/changes`, data);

    const added = (await changes()).at(-1);
    expect(fieldsOf(added!)).toMatchObject({
      "Belongs to": "Brightside Living",
      "Registration number": "None",
    });
  });

  it("shows a Closure added and removed by its weekday, date and name, or None", async () => {
    const id = await add("internal", "Closed SAS");
    const party = { party: "legalEntity", id } as const;
    await data.addClosure(party, { date: "2026-12-24", name: "Christmas Eve" });
    await data.addClosure(party, { date: "2026-08-14", name: null });
    await data.removeClosure(party, "2026-12-24");
    renderAt(`/entities/${id}/changes`, data);

    const [removed, unnamed, added] = await changes();
    expect(added).toHaveTextContent(/^Edited\s*Alice/);
    expect(fieldsOf(added!)).toEqual({
      Closure: "None → Thu 24 Dec 2026 · Christmas Eve",
    });
    expect(fieldsOf(unnamed!)).toEqual({ Closure: "None → Fri 14 Aug 2026" });
    expect(fieldsOf(removed!)).toEqual({
      Closure: "Thu 24 Dec 2026 · Christmas Eve → None",
    });
  });

  it("shows a Worked Holiday added and removed by its weekday and date, or None", async () => {
    const id = await add("internal", "Worked SAS");
    const party = { party: "legalEntity", id } as const;
    await data.addWorkedHoliday(party, "2026-12-25");
    await data.removeWorkedHoliday(party, "2026-12-25");
    renderAt(`/entities/${id}/changes`, data);

    const [removed, added] = await changes();
    expect(fieldsOf(added!)).toEqual({
      "Worked Holiday": "None → Fri 25 Dec 2026",
    });
    expect(fieldsOf(removed!)).toEqual({
      "Worked Holiday": "Fri 25 Dec 2026 → None",
    });
  });

  it("shows Archived and Restored Changes with Archived Yes or No", async () => {
    const id = await add("internal", "Archived SAS");
    await data.archiveLegalEntity(id);
    await data.restoreLegalEntity(id);
    renderAt(`/entities/${id}/changes`, data);

    const [restored, archived] = await changes();
    expect(restored).toHaveTextContent(/^Restored\s*Alice/);
    expect(fieldsOf(restored!)).toEqual({ Archived: "Yes → No" });
    expect(archived).toHaveTextContent(/^Archived\s*Alice/);
    expect(fieldsOf(archived!)).toEqual({ Archived: "No → Yes" });
  });

  it("lists the newest first, paged by changes-page", async () => {
    const id = await add("internal", "Paged SAS");
    for (let version = 2; version <= 11; version++) {
      await addChange(owner, {
        record: "legal-entity",
        kind: "edited",
        by: alice,
        before: { legalName: `Paged SAS ${version - 1}` },
        after: { id, version, legalName: `Paged SAS ${version}` },
      });
    }
    renderAt(`/entities/${id}/changes?q=paged`, data);

    const [newest] = await changes();
    expect(fieldsOf(newest!)).toEqual({
      "Legal name": "Paged SAS 10 → Paged SAS 11",
    });
    const next = within(
      screen.getByRole("navigation", { name: "Changes pages" }),
    ).getByRole("link", { name: /Next/ });
    expect(next).toHaveAttribute(
      "href",
      `/entities/${id}/changes?q=paged&changes-page=2`,
    );
    fireEvent.click(next);

    await screen.findAllByText("Added");
    expect(location()).toBe(`/entities/${id}/changes?q=paged&changes-page=2`);
  });

  it("lists its Pay groups' Changes with its own, newest first, each named by its current name", async () => {
    const id = await add("internal", "Payroll SAS");
    const payGroup = await addPayGroup(id, "Weekly", {
      frequency: "fortnightly",
      periodStart: "2026-01-05",
      rule: { kind: "weekday", weekday: "friday", placement: "last-of-period" },
    });
    await addChange(owner, {
      record: "pay-group",
      kind: "edited",
      by: alice,
      before: {
        name: "Weekly",
        frequency: "fortnightly",
        periodStart: "2026-01-05",
        rule: {
          kind: "weekday",
          weekday: "friday",
          placement: "last-of-period",
        },
      },
      after: {
        id: payGroup,
        version: 2,
        name: "Monthly salaried",
        frequency: "monthly",
        periodStart: null,
        rule: { kind: "day-of-month", day: 25, month: "period-month" },
      },
    });
    await addChange(owner, {
      record: "pay-group",
      kind: "archived",
      by: alice,
      before: { archived: false },
      after: { id: payGroup, version: 3, archived: true },
    });
    await owner
      .updateTable("payGroups")
      .set({ name: "Monthly salaried" })
      .where("id", "=", payGroup)
      .execute();
    renderAt(`/entities/${id}/changes`, data);

    const [archived, edited, added, first, own] = await changes();
    expect(first).toHaveTextContent(/^Added\s*Pay group Monthly\s*Alice/);
    expect(archived).toHaveTextContent(
      /^Archived\s*Pay group Monthly salaried\s*Alice/,
    );
    expect(fieldsOf(archived!)).toEqual({ Archived: "No → Yes" });
    expect(edited).toHaveTextContent(
      /^Edited\s*Pay group Monthly salaried\s*Alice/,
    );
    expect(fieldsOf(edited!)).toEqual({
      Name: "Weekly → Monthly salaried",
      "Pay frequency": "Fortnightly → Monthly",
      "Period start": "Mon 5 Jan 2026 → None",
      "Pay date rule":
        "on the last Friday of the period → on the 25th of the month",
    });
    expect(added).toHaveTextContent(
      /^Added\s*Pay group Monthly salaried\s*Alice/,
    );
    expect(fieldsOf(added!)).toEqual({
      Name: "Weekly",
      "Pay frequency": "Fortnightly",
      "Period start": "Mon 5 Jan 2026",
      "Pay date rule": "on the last Friday of the period",
      "Payroll provider": "Same as legal entity",
      "Milestone set": "Default",
      Archived: "No",
    });
    expect(own).toHaveTextContent(/^Added\s*Alice/);
  });

  it("lists its Pay groups' Supplementary cycles' Changes, each named by the cycle and its Pay group", async () => {
    const id = await add("internal", "Bonus SAS");
    const [monthly] = await data.listPayGroups(id);
    const added = await data.addSupplementaryCycle(id, monthly!.id, {
      name: "Quarterly bonus",
      frequency: "quarterly",
      periodStart: "2027-01-01",
      rule: { kind: "days-after-end", days: 25 },
      milestoneSetId: null,
    });
    if (!added.ok) throw new Error(added.failure);
    renderAt(`/entities/${id}/changes`, data);

    const [cycle] = await changes();
    expect(cycle).toHaveTextContent(
      /^Added\s*Supplementary cycle Quarterly bonus, of Monthly\s*Alice/,
    );
    expect(fieldsOf(cycle!)).toEqual({
      Name: "Quarterly bonus",
      "Pay frequency": "Quarterly",
      "Period start": "Fri 1 Jan 2027",
      "Pay date rule": "25 days after the period ends",
      "Milestone set": "Default",
      Archived: "No",
    });
  });

  it("lists a Supplementary cycle's Archived and Restored Changes", async () => {
    const id = await add("internal", "Archived bonus SAS");
    const [monthly] = await data.listPayGroups(id);
    const added = await data.addSupplementaryCycle(id, monthly!.id, {
      name: "Quarterly bonus",
      frequency: "quarterly",
      periodStart: "2027-01-01",
      rule: { kind: "days-after-end", days: 25 },
      milestoneSetId: null,
    });
    if (!added.ok) throw new Error(added.failure);
    await data.archiveSupplementaryCycle(id, monthly!.id, added.value.id);
    await data.restoreSupplementaryCycle(id, monthly!.id, added.value.id);
    renderAt(`/entities/${id}/changes`, data);

    const [restored, archived] = await changes();
    expect(restored).toHaveTextContent(
      /^Restored\s*Supplementary cycle Quarterly bonus, of Monthly\s*Alice/,
    );
    expect(fieldsOf(restored!)).toEqual({ Archived: "Yes → No" });
    expect(archived).toHaveTextContent(
      /^Archived\s*Supplementary cycle Quarterly bonus, of Monthly/,
    );
  });

  it("shows a backfilled Pay group's Added Change, by System", async () => {
    const id = await add("internal", "Backfilled SAS");
    // As if a server a deploy behind had added it, with no Pay group.
    await owner
      .deleteFrom("payGroups")
      .where("legalEntityId", "=", id)
      .execute();
    await backfillPayGroups(owner);
    renderAt(`/entities/${id}/changes`, data);

    const [backfilled, own] = await changes();
    expect(backfilled).toHaveTextContent(/^Added\s*Pay group Monthly\s*System/);
    expect(fieldsOf(backfilled!)).toEqual({
      Name: "Monthly",
      "Pay frequency": "Monthly",
      "Period start": "None",
      "Pay date rule": "on the last day of the period",
      Archived: "No",
    });
    expect(own).toHaveTextContent(/^Added\s*Alice/);
  });
});
