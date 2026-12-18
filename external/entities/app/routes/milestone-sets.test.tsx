import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets";
import { location, renderAt, shownAt } from "../test/render";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** Leaves only the seeded defaults. */
afterEach(() => removeAddedMilestoneSets(owner));

/** The seeded default with `name`'s id. */
async function idOf(name: string) {
  const { id } = await owner
    .selectFrom("milestoneSets")
    .select("id")
    .where("name", "=", name)
    .executeTakeFirstOrThrow();
  return id;
}

/** A Monthly External set with Milestones on both sides of the Pay date. */
const busy = {
  name: "Busy monthly",
  frequency: "monthly",
  kind: "external",
  versions: 3,
  milestones: [
    {
      name: "Input cutoff",
      side: "before",
      days: 3,
      role: "input-cutoff",
      legalEntity: false,
      account: true,
      payrollProvider: false,
      operationsTeam: false,
    },
    {
      name: "Approval",
      side: "before",
      days: 2,
      role: "payroll-approval",
      legalEntity: true,
      account: true,
      payrollProvider: false,
      operationsTeam: false,
    },
    {
      name: "Funding",
      side: "before",
      days: 0,
      role: null,
      legalEntity: true,
      account: false,
      payrollProvider: false,
      operationsTeam: false,
    },
    {
      name: "Pay date",
      side: "pay-date",
      days: 0,
      role: null,
      legalEntity: true,
      account: false,
      payrollProvider: false,
      operationsTeam: false,
    },
    {
      name: "Payslips issued",
      side: "after",
      days: 1,
      role: "payslips-issued",
      legalEntity: false,
      account: false,
      payrollProvider: true,
      operationsTeam: false,
    },
    {
      name: "Journal",
      side: "after",
      days: 1,
      role: "journal-posted",
      legalEntity: false,
      account: false,
      payrollProvider: true,
      operationsTeam: false,
    },
  ],
} as const;

/** The list column. */
const list = () => screen.findByRole("region", { name: "Milestone Sets" });

/** The rows' links, once they show. */
async function rows() {
  return within(
    await within(await list()).findByRole("list", { name: "Milestone sets" }),
  ).getAllByRole("link");
}

/** The names the list shows. */
async function shownNames() {
  return (await rows()).map(
    (row) => row.querySelector("[data-name]")!.textContent,
  );
}

/** Opens the list's dropdown labelled `label` and picks `option`. */
async function pick(label: string, option: string) {
  fireEvent.keyDown(
    within(await list()).getByRole("combobox", { name: label }),
    { key: "Enter" },
  );
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

/** The details in the header of the page whose title is `heading`, by label. */
function detailsOf(heading: HTMLElement) {
  const header = heading.closest("header")!;
  return Object.fromEntries(
    [...header.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling!.textContent,
    ]),
  );
}

describe("/milestones", () => {
  it("lists the open sets by name, each with its Pay frequency, kind, latest version and a Default badge", async () => {
    await addMilestoneSet(owner, { name: "Alternative weekly", versions: 2 });
    renderAt("/milestones?size=20", data);

    expect(await shownNames()).toEqual([
      "Alternative weekly",
      "Annually (external)",
      "Annually (internal)",
      "Fortnightly (external)",
      "Fortnightly (internal)",
      "Fortnightly, operations team sign-off",
      "Four-weekly (external)",
      "Four-weekly (internal)",
      "Half-yearly (external)",
      "Half-yearly (internal)",
      "Monthly (external)",
      "Monthly (internal)",
      "Off-cycle (external)",
      "Off-cycle (internal)",
      "Quarterly (external)",
      "Quarterly (internal)",
      "Semi-monthly (external)",
      "Semi-monthly (internal)",
      "Weekly (external)",
      "Weekly (internal)",
    ]);
    const [alternative, , , , , , , , , , , monthly, , offCycle] = await rows();
    expect(alternative).toHaveTextContent(
      /^Alternative weeklyWeekly · Internal · Version 2$/,
    );
    expect(monthly).toHaveTextContent(
      /^Monthly \(internal\)DefaultMonthly · Internal · Version 2$/,
    );
    expect(monthly).toHaveAttribute(
      "href",
      `/milestones/${await idOf("Monthly (internal)")}?size=20`,
    );
    expect(offCycle).toHaveTextContent(
      /^Off-cycle \(internal\)DefaultOff-cycle · Internal · Version 2$/,
    );
  });

  it("filters to the Off-cycle milestone set pool, a group of its own", async () => {
    await addMilestoneSet(owner, { name: "Bonus run", frequency: null });
    renderAt("/milestones?kind=internal", data);

    await pick("Pay frequency", "Off-cycle");

    await waitFor(() =>
      expect(location()).toBe("/milestones?frequency=off-cycle&kind=internal"),
    );
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Bonus run", "Off-cycle (internal)"]),
    );
  });

  it("asks to select a milestone set beside the list", async () => {
    renderAt("/milestones", data);

    expect(await screen.findByText("Select a milestone set")).toBeVisible();
  });

  it("searches names from the query, ignoring case", async () => {
    renderAt("/milestones?q=WEEKLY", data);

    expect(await shownNames()).toEqual([
      "Four-weekly (external)",
      "Four-weekly (internal)",
      "Weekly (external)",
      "Weekly (internal)",
    ]);
    expect(
      within(await list()).getByRole("searchbox", {
        name: "Search milestone sets",
      }),
    ).toHaveValue("WEEKLY");
  });

  it("says when nothing matches the search", async () => {
    renderAt("/milestones?q=zzz", data);

    expect(
      await within(await list()).findByText(/No milestone sets match/),
    ).toBeVisible();
  });

  it("filters by Pay frequency, keeping the rest of the query and starting at the first page", async () => {
    renderAt("/milestones?kind=internal&page=2&size=2", data);

    await pick("Pay frequency", "Monthly");

    await waitFor(() =>
      expect(location()).toBe(
        "/milestones?frequency=monthly&kind=internal&size=2",
      ),
    );
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Monthly (internal)"]),
    );

    await pick("Pay frequency", "All frequencies");
    await waitFor(() =>
      expect(location()).toBe("/milestones?kind=internal&size=2"),
    );
  });

  it("offers All frequencies, then each Pay frequency in order", async () => {
    renderAt("/milestones", data);

    fireEvent.keyDown(
      within(await list()).getByRole("combobox", { name: "Pay frequency" }),
      { key: "Enter" },
    );
    expect(
      (await screen.findAllByRole("option")).map(
        (option) => option.textContent,
      ),
    ).toEqual([
      "All frequencies",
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

  it("filters by kind, and back to All", async () => {
    renderAt("/milestones?frequency=weekly", data);

    await pick("Kind", "External");
    await waitFor(() =>
      expect(location()).toBe("/milestones?frequency=weekly&kind=external"),
    );
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Weekly (external)"]),
    );
    expect(
      within(await list()).getByRole("combobox", { name: "Kind" }),
    ).toHaveTextContent("External");

    await pick("Kind", "All kinds");
    await waitFor(() =>
      expect(location()).toBe("/milestones?frequency=weekly"),
    );
  });

  it("reads a malformed frequency, kind, page or size as its default", async () => {
    renderAt("/milestones?frequency=daily&kind=shared&page=x&size=y", data);

    expect(await shownNames()).toHaveLength(10);
    expect(within(await list()).getByText("Page 1 of 2")).toBeVisible();
    const [first] = await rows();
    expect(first).toHaveAttribute(
      "href",
      expect.not.stringMatching(/frequency|kind|page|size/),
    );
  });

  it("shows the last page for one past the end", async () => {
    renderAt("/milestones?page=9&size=8", data);

    expect(await within(await list()).findByText("Page 3 of 3")).toBeVisible();
    expect(await shownNames()).toEqual([
      "Semi-monthly (internal)",
      "Weekly (external)",
      "Weekly (internal)",
    ]);
  });

  it("pages, Previous and Next keeping the query", async () => {
    renderAt("/milestones?q=e&kind=external&page=2&size=1", data);

    const pager = within(await list()).getByRole("navigation", {
      name: "Pages",
    });
    expect(within(pager).getByText("Page 2 of 10")).toBeVisible();
    expect(
      within(pager).getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", "/milestones?q=e&kind=external&size=1");
    expect(
      within(pager).getByRole("link", { name: "Next page" }),
    ).toHaveAttribute("href", "/milestones?q=e&kind=external&page=3&size=1");
  });

  it("leaves Archived ones out, and Show archived lists only them, keeping the query", async () => {
    await addMilestoneSet(owner, { name: "Retired weekly", archived: true });
    renderAt("/milestones?frequency=weekly", data);

    expect(await shownNames()).toEqual([
      "Weekly (external)",
      "Weekly (internal)",
    ]);
    fireEvent.click(
      within(await list()).getByRole("link", { name: "Show archived" }),
    );

    await waitFor(() =>
      expect(location()).toBe("/milestones?frequency=weekly&archived"),
    );
    await waitFor(async () =>
      expect(await shownNames()).toEqual(["Retired weekly"]),
    );
    expect(
      within(await list()).getByRole("link", { name: "Hide archived" }),
    ).toHaveAttribute("href", "/milestones?frequency=weekly");
  });

  it("shows the list alone below md, and beside the selection from md", async () => {
    renderAt("/milestones", data);

    const column = await list();
    const selected = screen.getByRole("region", {
      name: "Selected milestone set",
    });
    expect(shownAt(column)).toEqual({ sm: true, md: true, lg: true });
    expect(shownAt(selected)).toEqual({ sm: false, md: true, lg: true });
  });
});

describe("/milestones/:id", () => {
  it("opens beside the list, highlighting its row, with its name, Default badge, Pay frequency, kind and version", async () => {
    const id = await idOf("Monthly (internal)");
    renderAt(`/milestones/${id}?kind=internal`, data);

    const page = await screen.findByRole("article");
    const heading = within(page).getByRole("heading", {
      level: 2,
      name: "Monthly (internal)",
    });
    expect(heading.parentElement).toHaveTextContent(
      /^Monthly \(internal\)Default$/,
    );
    expect(detailsOf(heading)).toEqual({
      "Pay frequency": "Monthly",
      Kind: "Internal",
      "Latest version": "Version 2",
    });
    const highlighted = (await rows()).filter(
      (row) => row.getAttribute("aria-current") === "page",
    );
    expect(
      highlighted.map((row) => row.querySelector("[data-name]")!.textContent),
    ).toEqual(["Monthly (internal)"]);
  });

  it("says an Off-cycle milestone set is for Off-cycles", async () => {
    const id = await idOf("Off-cycle (external)");
    renderAt(`/milestones/${id}`, data);

    const page = await screen.findByRole("article");
    const heading = within(page).getByRole("heading", {
      level: 2,
      name: "Off-cycle (external)",
    });
    expect(detailsOf(heading)).toEqual({
      "Pay frequency": "Off-cycle",
      Kind: "External",
      "Latest version": "Version 2",
    });
  });

  it("lists the latest version's Milestones in order, each with its role, Parties and gap in words", async () => {
    const id = await addMilestoneSet(owner, busy);
    renderAt(`/milestones/${id}`, data);

    const page = await screen.findByRole("article");
    expect(detailsOf(within(page).getByRole("heading", { level: 2 }))).toEqual({
      "Pay frequency": "Monthly",
      Kind: "External",
      "Latest version": "Version 3",
    });
    const milestones = within(
      within(page).getByRole("list", { name: "Milestones" }),
    ).getAllByRole("listitem");
    expect(milestones.map((milestone) => milestone.textContent)).toEqual([
      "Input cutoffInput cutoffAccount3 days before Approval",
      "ApprovalPayroll approvalLegal entity, Account2 days before Funding",
      "FundingLegal entityOn the same day as Pay date",
      "Pay dateLegal entity",
      "Payslips issuedPayslips issuedPayroll provider1 day after Pay date",
      "JournalJournal postedPayroll provider1 day after Payslips issued",
    ]);
  });

  it("opens an Archived one with Show archived off, badged, with no row highlighted", async () => {
    const id = await addMilestoneSet(owner, {
      name: "Retired weekly",
      archived: true,
    });
    renderAt(`/milestones/${id}`, data);

    const page = await screen.findByRole("article");
    expect(
      within(page).getByRole("heading", { level: 2, name: "Retired weekly" })
        .parentElement,
    ).toHaveTextContent(/^Retired weeklyArchived$/);
    expect(
      (await rows()).filter((row) => row.hasAttribute("aria-current")),
    ).toEqual([]);
  });

  it("has its Used by and Changes tabs, keeping the query", async () => {
    const id = await idOf("Weekly (external)");
    renderAt(`/milestones/${id}?q=weekly`, data);

    const page = await screen.findByRole("article");
    const tabs = within(
      within(page).getByRole("navigation", { name: "Milestone set" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Used by",
      "Versions",
      "Changes",
    ]);
    expect(tabs[0]).toHaveAttribute("href", `/milestones/${id}?q=weekly`);
    expect(tabs[2]).toHaveAttribute(
      "href",
      `/milestones/${id}/changes?q=weekly`,
    );
  });

  it.each([
    ["an unknown id", `/milestones/${newId()}?q=x`],
    ["a malformed id", "/milestones/not-an-id?q=x"],
    ["a malformed id on its Changes tab", "/milestones/not-an-id/changes?q=x"],
  ])(
    "is not found for %s, linking back to the list with its query",
    async (_, url) => {
      renderAt(url, data);

      expect(
        await screen.findByRole("heading", { name: "Milestone set not found" }),
      ).toBeVisible();
      expect(
        screen.getByRole("link", { name: "All milestone sets" }),
      ).toHaveAttribute("href", "/milestones?q=x");
    },
  );

  it("shows itself alone below md, with a link back, and beside the list from md", async () => {
    renderAt(
      `/milestones/${await idOf("Weekly (internal)")}?kind=internal`,
      data,
    );

    const page = await screen.findByRole("article");
    const column = screen.getByRole("region", { name: "Milestone Sets" });
    const selected = screen.getByRole("region", {
      name: "Selected milestone set",
    });
    expect(shownAt(column)).toEqual({ sm: false, md: true, lg: true });
    expect(shownAt(selected)).toEqual({ sm: true, md: true, lg: true });
    const back = within(page).getByRole("link", { name: "All milestone sets" });
    expect(back).toHaveAttribute("href", "/milestones?kind=internal");
    expect(shownAt(back)).toEqual({ sm: true, md: false, lg: false });
  });
});

describe("/milestones/:id/changes", () => {
  /** A Change's fields, by label. */
  const fieldsOf = (change: HTMLElement) =>
    Object.fromEntries(
      [...change.querySelectorAll('dl[aria-label="Fields"] dt')].map(
        (label) => [label.textContent, label.nextElementSibling!.textContent],
      ),
    );

  it("shows a seeded default's Added Change, by System, with its fields and version 1", async () => {
    const id = await idOf("Monthly (external)");
    renderAt(`/milestones/${id}/changes?q=monthly`, data);

    const page = await screen.findByRole("article");
    expect(
      within(
        within(page).getByRole("navigation", { name: "Milestone set" }),
      ).getByRole("link", { name: "Changes" }),
    ).toHaveAttribute("aria-current", "page");
    const changes = within(
      await within(page).findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    const added = changes.find((change) =>
      /^Added\s*System/.test(change.textContent ?? ""),
    )!;
    expect(fieldsOf(added)).toEqual({
      Name: "Monthly (external)",
      "Pay frequency": "Monthly",
      Kind: "External",
      Default: "Yes",
      Archived: "No",
      Milestones: "Pay date · Legal entity",
      Version: "Version 1",
    });
  });

  it("shows an Off-cycle default's Added Change with Off-cycle as its Pay frequency", async () => {
    const id = await idOf("Off-cycle (internal)");
    renderAt(`/milestones/${id}/changes`, data);

    const page = await screen.findByRole("article");
    const changes = within(
      await within(page).findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    const added = changes.find((change) =>
      /^Added\s*System/.test(change.textContent ?? ""),
    )!;
    expect(fieldsOf(added)).toEqual(
      expect.objectContaining({
        Name: "Off-cycle (internal)",
        "Pay frequency": "Off-cycle",
        Kind: "Internal",
      }),
    );
  });

  it("lists its Changes newest first", async () => {
    const id = await idOf("Weekly (internal)");
    for (const [version, archived] of [
      [3, true],
      [4, false],
    ] as const) {
      await owner
        .insertInto("history")
        .values({
          id: newId(),
          recordKind: "milestone-set",
          recordId: id,
          version,
          kind: archived ? "archived" : "restored",
          author: JSON.stringify(SYSTEM),
          before: JSON.stringify({ archived: !archived }),
          after: JSON.stringify({ archived }),
        })
        .execute();
    }
    renderAt(`/milestones/${id}/changes?q=weekly&changes-page=1`, data);

    const changes = await screen.findByRole("list", { name: "Changes" });
    expect(
      [...changes.children].map(
        (change) => change.querySelector("header")!.firstChild!.textContent,
      ),
    ).toEqual(["Restored", "Archived", "Edited", "Added"]);
  });

  it("pages its Changes by changes-page, keeping the list's query", async () => {
    const id = await idOf("Fortnightly (internal)");
    for (let version = 3; version <= 11; version++) {
      await owner
        .insertInto("history")
        .values({
          id: newId(),
          recordKind: "milestone-set",
          recordId: id,
          version,
          kind: "edited",
          author: JSON.stringify(SYSTEM),
          before: JSON.stringify({ name: `Name ${version - 1}` }),
          after: JSON.stringify({ name: `Name ${version}` }),
        })
        .execute();
    }
    renderAt(`/milestones/${id}/changes?q=fort&changes-page=2`, data);

    const changes = await screen.findByRole("list", { name: "Changes" });
    expect(changes.children).toHaveLength(1);
    expect(changes.children[0]).toHaveTextContent(/^Added/);
    const pager = screen.getByRole("navigation", { name: "Changes pages" });
    expect(
      within(pager).getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", `/milestones/${id}/changes?q=fort`);
  });

  it("shows each Milestone of a Change in order, with its role, Parties and gap", async () => {
    const id = await addMilestoneSet(owner, busy);
    await owner
      .insertInto("history")
      .values({
        id: newId(),
        recordKind: "milestone-set",
        recordId: id,
        version: 1,
        kind: "added",
        author: JSON.stringify(SYSTEM),
        before: null,
        after: JSON.stringify({ milestones: busy.milestones }),
      })
      .execute();
    renderAt(`/milestones/${id}/changes`, data);

    const changes = await screen.findByRole("list", { name: "Changes" });
    const milestones = within(changes).getByRole("list", {
      name: "Milestones",
    });
    expect(
      within(milestones)
        .getAllByRole("listitem")
        .map((milestone) => milestone.textContent),
    ).toEqual([
      "Input cutoff · Input cutoff · Account · 3 days before Approval",
      "Approval · Payroll approval · Legal entity, Account · 2 days before Funding",
      "Funding · Legal entity · On the same day as Pay date",
      "Pay date · Legal entity",
      "Payslips issued · Payslips issued · Payroll provider · 1 day after Pay date",
      "Journal · Journal posted · Payroll provider · 1 day after Payslips issued",
    ]);
  });
});

describe("the sections strip", () => {
  /** The strip, once it shows. */
  const strip = () => screen.findByRole("navigation", { name: "Sections" });

  it("links Milestones, the current section, keeping its query, and the others without it", async () => {
    renderAt(
      `/milestones/${await idOf("Weekly (internal)")}?q=weekly&frequency=weekly&kind=internal`,
      data,
    );

    const live = within(await strip()).getByRole("link", {
      name: "Milestones",
    });
    expect(live).toHaveAttribute(
      "href",
      "/milestones?q=weekly&frequency=weekly&kind=internal",
    );
    expect(live).toHaveAttribute("aria-current", "page");
    expect(
      within(await strip()).getByRole("link", { name: "Legal Entities" }),
    ).toHaveAttribute("href", "/entities");
    expect(
      within(await strip()).getByRole("link", { name: "Payroll Providers" }),
    ).toHaveAttribute("href", "/providers");
  });

  it("links Milestones without another section's query", async () => {
    renderAt("/providers?q=lohn&kind=external", data);

    expect(
      within(await strip()).getByRole("link", { name: "Milestones" }),
    ).toHaveAttribute("href", "/milestones");
  });
});
