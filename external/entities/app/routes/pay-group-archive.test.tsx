import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { payDateStructureColumnsOf } from "../data/pay-groups.server";
import type { PayDateStructure } from "../lib/pay-groups";
import { openPayGroupActions } from "../test/pay-group-actions";
import { monthlyPayGroup } from "../test/pay-groups";
import { recipherPayroll } from "../test/payroll-providers";
import { location, renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules";
import { networkFailure, serverError } from "../test/server-action";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// The tests add Legal Entities and Pay groups, and Archive and restore
// them, so they get their own database.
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

const lastDay: PayDateStructure = {
  frequency: "monthly",
  periodStart: null,
  rule: { kind: "last-day" },
};

/** Gives the Legal Entity a Pay group, returning its id. */
async function addPayGroup(
  legalEntityId: string,
  name: string,
  archived = false,
  structure = lastDay,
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

/** The Pay groups tab's rows' names, in order, with whether they're Archived. */
async function listed() {
  const rows = within(
    await screen.findByRole("list", { name: "Pay groups" }),
  ).getAllByRole("listitem");
  return rows.map(
    (row) =>
      `${row.querySelector("[data-pay-group-name]")!.textContent}${
        within(row).queryByText("Archived") ? " (archived)" : ""
      }`,
  );
}

/** Turns the Pay groups tab's Show archived on, once it shows. */
async function showArchived() {
  fireEvent.click(await screen.findByRole("switch", { name: "Show archived" }));
}

/** The header's Pay groups detail, by its label and value. */
function headerPayGroups() {
  const header = within(screen.getByRole("article"))
    .getByRole("heading", { level: 2 })
    .closest("header")!;
  const label = [...header.querySelectorAll("dt")].find((dt) =>
    dt.textContent?.startsWith("Pay group"),
  )!;
  return `${label.textContent}: ${label.nextElementSibling!.textContent}`;
}

/** The Pay group `name`'s action `action`, from its row's menu, once it shows. */
async function action(name: string, action: "Edit" | "Archive" | "Restore") {
  return within(await openPayGroupActions(await row(name), name)).getByRole(
    "menuitem",
    { name: action },
  );
}

/** The Pay group `name`'s row's menu's actions, by name. */
async function actions(name: string) {
  return within(await openPayGroupActions(await row(name), name))
    .getAllByRole("menuitem")
    .map((item) => item.textContent);
}

/** Closes the open actions menu. */
async function closeMenu() {
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
}

/** Archives the Pay group `name` from its row's menu, confirming. */
async function archive(name: string) {
  fireEvent.click(await action(name, "Archive"));
  fireEvent.click(
    within(
      await screen.findByRole("dialog", { name: `Archive ${name}?` }),
    ).getByRole("button", { name: "Archive" }),
  );
}

describe("the Pay groups tab's actions", () => {
  it("has a menu on each row: Edit, View schedules, Generate schedules on an open one, then Archive, or Restore on an Archived one", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly");
    await addPayGroup(id, "Old", true);
    renderAt(`/entities/${id}`, data);
    await showArchived();

    for (const name of ["Monthly", "Weekly"]) {
      expect(await actions(name)).toEqual([
        "Edit",
        "View schedules",
        "Generate schedules",
        "Archive",
      ]);
      expect(
        screen.getByRole("menuitem", { name: "Archive" }),
      ).not.toHaveAttribute("aria-disabled");
      await closeMenu();
    }
    expect(await actions("Old")).toEqual(["Edit", "View schedules", "Restore"]);
  });

  it("goes to the Pay group's Schedules, or to generate them, from its menu", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    renderAt(`/entities/${id}`, data);

    const menu = await openPayGroupActions(await row("Monthly"), "Monthly");
    expect(
      within(menu).getByRole("menuitem", { name: "View schedules" }),
    ).toHaveAttribute("href", `/schedules/${monthly}`);
    expect(
      within(menu).getByRole("menuitem", { name: "Generate schedules" }),
    ).toHaveAttribute("href", `/schedules/generate?payGroup=${monthly}`);
  });

  it("disables Archive on the last open Pay group, saying why", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Old", true);
    renderAt(`/entities/${id}`, data);

    const archive = await action("Monthly", "Archive");
    expect(archive).toHaveAttribute("aria-disabled", "true");
    expect(archive).toHaveAccessibleDescription(
      "A legal entity needs at least one pay group",
    );
    expect(
      within(screen.getByRole("menu")).getByText(
        "A legal entity needs at least one pay group",
      ),
    ).toBeVisible();

    fireEvent.click(archive);

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("has no Archive or Restore on an Archived Legal Entity", async () => {
    const id = await addLegalEntity(true);
    await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly");
    await addPayGroup(id, "Old", true);
    renderAt(`/entities/${id}`, data);

    const list = await screen.findByRole("list", { name: "Pay groups" });
    expect(within(list).queryAllByRole("button")).toEqual([]);
  });
});

describe("archiving a Pay group", () => {
  it("asks first, then shows it Archived and last, with the header and a toast, keeping the list's query", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly", false, {
      frequency: "weekly",
      periodStart: "2026-01-05",
      rule: { kind: "days-after-end", days: 3 },
    });
    renderAt(`/entities/${id}?q=payroll`, data);
    await showArchived();
    await row("Monthly");
    expect(headerPayGroups()).toBe("Pay groups: 2: Monthly, Weekly");

    fireEvent.click(await action("Monthly", "Archive"));
    const dialog = await screen.findByRole("dialog", {
      name: "Archive Monthly?",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await listed()).toEqual(["Monthly", "Weekly"]);

    await archive("Monthly");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Archived Monthly",
    );
    await waitFor(async () =>
      expect(await listed()).toEqual(["Weekly", "Monthly (archived)"]),
    );
    expect(headerPayGroups()).toBe(
      "Pay group: Weekly from Mon 5 Jan 2026 · paid 3 days after the period ends",
    );
    expect(location()).toBe(`/entities/${id}?q=payroll`);
    expect(await action("Weekly", "Archive")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("refuses the last open Pay group, though the page didn't know, and shows it as it is", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    const weekly = await addPayGroup(id, "Weekly");
    renderAt(`/entities/${id}`, data);
    await showArchived();
    await row("Monthly");
    // Archived by someone else since the page loaded.
    await data.archivePayGroup(id, weekly);

    await archive("Monthly");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t archive Monthly: a legal entity needs at least one pay group",
    );
    await waitFor(async () =>
      expect(await listed()).toEqual(["Monthly", "Weekly (archived)"]),
    );
    expect(await action("Monthly", "Archive")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.queryByRole("status")).toBeNull();
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])(
    "keeps the tab as it was when %s, with an error toast",
    async (_, server) => {
      const id = await addLegalEntity();
      await addPayGroup(id, "Monthly");
      await addPayGroup(id, "Weekly");
      renderAt(`/entities/${id}`, data, { server });

      await archive("Monthly");

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn’t archive Monthly: something went wrong. Try again.",
      );
      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(await listed()).toEqual(["Monthly", "Weekly"]);
    },
  );
});

describe("restoring a Pay group", () => {
  it("restores it without asking, with the header and a toast", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly", true);
    renderAt(`/entities/${id}?q=payroll`, data);
    await showArchived();
    await row("Weekly");
    expect(headerPayGroups()).toBe(
      "Pay group: Monthly · paid on the last day of the period",
    );

    fireEvent.click(await action("Weekly", "Restore"));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Restored Weekly",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(async () =>
      expect(await listed()).toEqual(["Monthly", "Weekly"]),
    );
    expect(headerPayGroups()).toBe("Pay groups: 2: Monthly, Weekly");
    expect(location()).toBe(`/entities/${id}?q=payroll`);
  });

  it("is refused once its Legal Entity is Archived, showing it as it is", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly", true);
    renderAt(`/entities/${id}`, data);
    await showArchived();
    await row("Weekly");
    // Archived by someone else since the page loaded.
    await data.archiveLegalEntity(id);

    fireEvent.click(await action("Weekly", "Restore"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t restore Weekly: its Legal Entity was archived",
    );
    await waitFor(async () =>
      expect(
        within(
          await screen.findByRole("list", { name: "Pay groups" }),
        ).queryAllByRole("button"),
      ).toEqual([]),
    );
    expect(await listed()).toEqual(["Monthly", "Weekly (archived)"]);
  });

  it("keeps the tab as it was when the server fails, with an error toast", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly", true);
    renderAt(`/entities/${id}`, data, { server: serverError });
    await showArchived();

    fireEvent.click(await action("Weekly", "Restore"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t restore Weekly: something went wrong. Try again.",
    );
    expect(await listed()).toEqual(["Monthly", "Weekly (archived)"]);
  });
});

describe("restoring a Legal Entity", () => {
  it("brings back its Pay groups as they were, with their actions", async () => {
    const id = await addLegalEntity(true);
    await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly");
    await addPayGroup(id, "Old", true);
    renderAt(`/entities/${id}`, data);
    await showArchived();
    await row("Monthly");

    fireEvent.click(
      within(screen.getByRole("article").querySelector("header")!).getByRole(
        "button",
        { name: "Restore" },
      ),
    );

    await waitFor(async () =>
      expect(
        within(await row("Old")).getByRole("button", {
          name: "Actions for Old",
        }),
      ).toBeInTheDocument(),
    );
    expect(await listed()).toEqual(["Monthly", "Weekly", "Old (archived)"]);
    expect(await actions("Old")).toEqual(["Edit", "View schedules", "Restore"]);
    await closeMenu();
    expect(await action("Monthly", "Archive")).not.toHaveAttribute(
      "aria-disabled",
    );
  });
});

describe("the Archive dialog", () => {
  beforeEach(() => {
    // Friday 11 December 2026, so Dec 2026 is the first Pay period.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("says it discards the Pay group's Drafts, only when it has any", async () => {
    const { legalEntityId, payGroupId, milestoneSetId } =
      await addSchedulablePayGroup(owner, data, "LT");
    await data.addPayGroup(legalEntityId, {
      ...monthlyPayGroup,
      name: "Second",
      milestoneSetId,
    });
    await holdCountryYears(owner, "LT", { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-02-01",
    });
    renderAt(`/entities/${legalEntityId}`, data);

    fireEvent.click(await action("Monthly", "Archive"));
    expect(
      await screen.findByRole("dialog", { name: "Archive Monthly?" }),
    ).toHaveTextContent(
      "It discards its 3 draft schedules, which restoring won’t bring back.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(await action("Second", "Archive"));
    expect(
      await screen.findByRole("dialog", { name: "Archive Second?" }),
    ).not.toHaveTextContent("draft");
  });

  it("counts its Drafts across its Cycles", async () => {
    const added = await addSchedulablePayGroup(owner, data, "LU");
    await data.addPayGroup(added.legalEntityId, {
      ...monthlyPayGroup,
      name: "Second",
      milestoneSetId: added.milestoneSetId,
    });
    await holdCountryYears(owner, "LU", { 2026: {}, 2027: {} });
    const { cycle } = await addSupplementaryCycle(owner, data, added);
    await data.generateSchedules(regularCycleOf(added.payGroupId), {
      from: "2026-12-01",
      to: "2027-02-01",
    });
    await data.generateSchedules(cycle, {
      from: "2026-10-01",
      to: "2027-01-01",
    });
    renderAt(`/entities/${added.legalEntityId}`, data);

    fireEvent.click(await action("Monthly", "Archive"));
    expect(
      await screen.findByRole("dialog", { name: "Archive Monthly?" }),
    ).toHaveTextContent(
      "It discards 5 draft schedules across 2 cycles, which restoring won’t bring back.",
    );
  });
});
