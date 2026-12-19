import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { payDateStructureColumnsOf } from "../data/pay-groups.server";
import type { PayDateStructure } from "../lib/pay-groups";
import { recipherPayroll } from "../test/payroll-providers";
import { renderAt } from "../test/render";

// The tests add Legal Entities and Pay groups, so they get their own
// database.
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

/** Gives the Legal Entity `legalEntityId` a Pay group, returning its id. */
async function addPayGroup(
  legalEntityId: string,
  name: string,
  structure: PayDateStructure = {
    frequency: "monthly",
    periodStart: null,
    rule: { kind: "last-day" },
  },
  archived = false,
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

/** The Pay groups tab's rows, once they show. */
async function rows() {
  return within(
    await screen.findByRole("list", { name: "Pay groups" }),
  ).getAllByRole("listitem");
}

/** The header's details, by label, once the page shows. */
async function details() {
  const heading = within(await screen.findByRole("article")).getByRole(
    "heading",
    { level: 2 },
  );
  const header = heading.closest("header")!;
  return Object.fromEntries(
    [...header.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling as HTMLElement,
    ]),
  );
}

describe("/entities/:id, its Pay groups", () => {
  it("is the page's first tab, at its own address, before Workers, Holidays and Changes, keeping the list's search", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    renderAt(`/entities/${id}?q=payroll`, data);

    expect(await rows()).toHaveLength(1);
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
    expect(tabs[0]).toHaveAttribute("href", `/entities/${id}?q=payroll`);
    expect(tabs[0]).toHaveAttribute("aria-current", "page");
    expect(tabs[4]).toHaveAttribute(
      "href",
      `/entities/${id}/changes?q=payroll`,
    );
    expect(tabs[1]).not.toHaveAttribute("aria-current");
    expect(tabs[2]).not.toHaveAttribute("aria-current");
    expect(tabs[3]).not.toHaveAttribute("aria-current");
    expect(tabs[4]).not.toHaveAttribute("aria-current");
  });

  it("lists each one's name and its Pay frequency and rule in words, open ones first, then, with Show archived, Archived ones with a badge", async () => {
    const id = await addLegalEntity();
    await addPayGroup(
      id,
      "Zebra weekly",
      {
        frequency: "weekly",
        periodStart: "2026-01-05",
        rule: { kind: "days-after-end", days: 1 },
      },
      true,
    );
    await addPayGroup(id, "Monthly salaried");
    await addPayGroup(id, "Archived monthly", undefined, true);
    await addPayGroup(id, "Fortnightly hourly", {
      frequency: "fortnightly",
      periodStart: "2026-01-05",
      rule: { kind: "weekday", weekday: "friday", placement: "last-of-period" },
    });
    renderAt(`/entities/${id}`, data);
    expect(
      (await rows()).map(
        (row) => row.querySelector("[data-pay-group-name]")!.textContent,
      ),
    ).toEqual(["Fortnightly hourly", "Monthly salaried"]);

    fireEvent.click(screen.getByRole("switch", { name: "Show archived" }));

    const shown = (await rows()).map((row) => ({
      name: row.querySelector("[data-pay-group-name]")!.textContent,
      structure: row.querySelector("[data-pay-date-structure]")!.textContent,
      archived: within(row).queryByText("Archived") !== null,
    }));
    expect(shown).toEqual([
      {
        name: "Fortnightly hourly",
        structure:
          "Fortnightly from Mon 5 Jan 2026 · paid on the last Friday of the period",
        archived: false,
      },
      {
        name: "Monthly salaried",
        structure: "Monthly · paid on the last day of the period",
        archived: false,
      },
      {
        name: "Archived monthly",
        structure: "Monthly · paid on the last day of the period",
        archived: true,
      },
      {
        name: "Zebra weekly",
        structure:
          "Weekly from Mon 5 Jan 2026 · paid 1 day after the period ends",
        archived: true,
      },
    ]);
  });

  it("reads every Pay frequency and kind of Pay date rule in words", async () => {
    const id = await addLegalEntity();
    const structures: [PayDateStructure, string][] = [
      [
        { frequency: "monthly", periodStart: null, rule: { kind: "last-day" } },
        "Monthly · paid on the last day of the period",
      ],
      [
        {
          frequency: "weekly",
          periodStart: "2026-03-04",
          rule: { kind: "days-before-end", days: 1 },
        },
        "Weekly from Wed 4 Mar 2026 · paid 1 day before the period ends",
      ],
      [
        {
          frequency: "four-weekly",
          periodStart: "2025-12-29",
          rule: { kind: "days-before-end", days: 3 },
        },
        "Four-weekly from Mon 29 Dec 2025 · paid 3 days before the period ends",
      ],
      [
        {
          frequency: "fortnightly",
          periodStart: "2026-01-05",
          rule: { kind: "days-after-end", days: 14 },
        },
        "Fortnightly from Mon 5 Jan 2026 · paid 14 days after the period ends",
      ],
      [
        {
          frequency: "semi-monthly",
          periodStart: null,
          rule: {
            kind: "weekday",
            weekday: "monday",
            placement: "first-after-end",
          },
        },
        "Semi-monthly · paid on the first Monday after the period ends",
      ],
      [
        {
          frequency: "semi-monthly",
          periodStart: null,
          rule: {
            kind: "weekday",
            weekday: "thursday",
            placement: "last-of-period",
          },
        },
        "Semi-monthly · paid on the last Thursday of the period",
      ],
      [
        {
          frequency: "monthly",
          periodStart: null,
          rule: { kind: "day-of-month", day: 1, month: "period-month" },
        },
        "Monthly · paid on the 1st of the month",
      ],
      [
        {
          frequency: "monthly",
          periodStart: null,
          rule: { kind: "day-of-month", day: 22, month: "following-month" },
        },
        "Monthly · paid on the 22nd of the following month",
      ],
      [
        {
          frequency: "monthly",
          periodStart: null,
          rule: { kind: "day-of-month", day: 23, month: "period-month" },
        },
        "Monthly · paid on the 23rd of the month",
      ],
      [
        {
          frequency: "monthly",
          periodStart: null,
          rule: { kind: "day-of-month", day: 11, month: "period-month" },
        },
        "Monthly · paid on the 11th of the month",
      ],
      [
        {
          frequency: "monthly",
          periodStart: null,
          rule: { kind: "day-of-month", day: 31, month: "following-month" },
        },
        "Monthly · paid on the 31st of the following month",
      ],
    ];
    // Named in order, so they're listed in it.
    for (const [index, [structure]] of structures.entries()) {
      await addPayGroup(
        id,
        `Group ${String(index).padStart(2, "0")}`,
        structure,
      );
    }
    renderAt(`/entities/${id}`, data);

    expect(
      (await rows()).map(
        (row) => row.querySelector("[data-pay-date-structure]")!.textContent,
      ),
    ).toEqual(structures.map(([, words]) => words));
  });

  it("puts Show archived below the list, on Add pay group's line", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    renderAt(`/entities/${id}`, data);

    const list = await screen.findByRole("list", { name: "Pay groups" });
    const toggle = screen.getByRole("switch", { name: "Show archived" });
    expect(toggle).not.toBeChecked();
    expect(
      list.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Add pay group" }).parentElement,
    ).toBe(toggle.closest("label")!.parentElement);
  });

  it("turns Show archived on at first when the link that opened the tab goes to an Archived one", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    const archived = await addPayGroup(id, "Old weekly", undefined, true);
    renderAt(`/entities/${id}#pay-group-${archived}`, data);

    expect(
      (await rows()).map(
        (row) => row.querySelector("[data-pay-group-name]")!.textContent,
      ),
    ).toEqual(["Monthly", "Old weekly"]);
    expect(screen.getByRole("switch", { name: "Show archived" })).toBeChecked();
  });

  it("says there's no pay group yet for a Legal Entity with none", async () => {
    const id = await addLegalEntity();
    renderAt(`/entities/${id}`, data);

    expect(await screen.findByRole("note")).toHaveTextContent(
      /^No pay group yet: add one$/,
    );
    expect(screen.queryByRole("list", { name: "Pay groups" })).toBeNull();
  });

  it("shows an Archived Legal Entity's Pay groups as they were", async () => {
    const id = await addLegalEntity(true);
    await addPayGroup(id, "Monthly");
    renderAt(`/entities/${id}`, data);

    expect(
      (await rows()).map(
        (row) => row.querySelector("[data-pay-group-name]")!.textContent,
      ),
    ).toEqual(["Monthly"]);
  });

  it("counts each one's open Supplementary cycles, linking to them on their tab, keeping the list's search", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly");
    const cycleOf = (name: string) =>
      data.addSupplementaryCycle(id, monthly, {
        name,
        frequency: "quarterly",
        periodStart: "2026-01-01",
        rule: { kind: "last-day" },
        milestoneSetId: null,
      });
    await cycleOf("Quarterly bonus");
    await cycleOf("Commission");
    const old = await cycleOf("Old bonus");
    if (!old.ok) throw new Error(old.failure);
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", old.value.id)
      .execute();
    renderAt(`/entities/${id}?q=payroll`, data);

    const [monthlyRow, weeklyRow] = await rows();
    const count = within(monthlyRow!).getByRole("link", {
      name: "2 supplementary cycles",
    });
    expect(count).toHaveAttribute(
      "href",
      `/entities/${id}/supplementary-cycles?q=payroll#cycles-of-${monthly}`,
    );
    expect(
      weeklyRow!.querySelector("[data-pay-group-supplementary-cycles]"),
    ).toBeNull();
  });

  it("never shows another Legal Entity's Pay groups", async () => {
    const id = await addLegalEntity();
    const other = await addLegalEntity();
    await addPayGroup(id, "Ours");
    await addPayGroup(other, "Theirs");
    renderAt(`/entities/${id}`, data);

    expect(
      (await rows()).map(
        (row) => row.querySelector("[data-pay-group-name]")!.textContent,
      ),
    ).toEqual(["Ours"]);
  });
});

describe("/entities/:id, its header's Pay groups", () => {
  it("shows one open Pay group's rule in words, leaving Archived ones out", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly", {
      frequency: "monthly",
      periodStart: null,
      rule: { kind: "days-after-end", days: 1 },
    });
    await addPayGroup(id, "Old weekly", undefined, true);
    renderAt(`/entities/${id}`, data);

    const shown = await details();
    expect(Object.keys(shown)).toEqual([
      "Belongs to",
      "Country",
      "Payroll provider",
      "Operations team",
      "Registration number",
      "Pay group",
    ]);
    expect(shown["Pay group"]).toHaveTextContent(
      /^Monthly · paid 1 day after the period ends$/,
    );
  });

  it("shows the count and names of several, each linking to its row on the tab, keeping the list's search", async () => {
    const id = await addLegalEntity();
    const weekly = await addPayGroup(id, "Weekly hourly", {
      frequency: "weekly",
      periodStart: "2026-01-05",
      rule: { kind: "last-day" },
    });
    const monthly = await addPayGroup(id, "Monthly salaried");
    await addPayGroup(id, "Archived", undefined, true);
    renderAt(`/entities/${id}/changes?q=payroll`, data);

    const shown = (await details())["Pay groups"]!;
    expect(shown).toHaveTextContent(/^2: Monthly salaried, Weekly hourly$/);
    expect(
      within(shown)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual([
      `/entities/${id}?q=payroll#pay-group-${monthly}`,
      `/entities/${id}?q=payroll#pay-group-${weekly}`,
    ]);
  });

  it("gives each row the id the header links to", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    renderAt(`/entities/${id}`, data);

    const [row] = await rows();
    expect(row).toHaveAttribute("id", `pay-group-${monthly}`);
  });

  it("shows None for a Legal Entity with no open Pay group", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Archived", undefined, true);
    renderAt(`/entities/${id}`, data);

    expect((await details())["Pay group"]).toHaveTextContent(/^None$/);
  });
});
