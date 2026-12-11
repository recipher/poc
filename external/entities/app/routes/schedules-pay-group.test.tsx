import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { payDateMilestone, type Milestone } from "../lib/milestone-sets";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets";
import { monthlyPayGroup } from "../test/pay-groups";
import { recipherPayroll } from "../test/payroll-providers";
import { renderAt } from "../test/render";

// The tests add Legal Entities and Milestone sets, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** Recipher Ltd's seeded Pay groups. */
const recipherMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG001";
const recipherWeekly = "01KJ4M8Z2B3W5Q6R7T8V9PG002";

/** Today, as the grid's first period contains it: Friday 11 December 2026. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(async () => {
  vi.useRealTimers();
  await removeAddedMilestoneSets(owner);
});

/** A Milestone, before the Pay date unless `changes` say otherwise. */
const milestone = (name: string, changes: Partial<Milestone> = {}) => ({
  name,
  side: "before" as const,
  days: 2,
  role: null,
  legalEntity: true,
  account: false,
  payrollProvider: false,
  ...changes,
});

/**
 * Adds an Internal Legal Entity in GB whose Monthly Pay group names a set,
 * "Busy monthly", at version 2: Cutoff, the Pay date, then Journal. The
 * Pay group's id.
 */
async function addBusyMonthly() {
  const milestoneSetId = await addMilestoneSet(owner, {
    name: "Busy monthly",
    frequency: "monthly",
    versions: 2,
    milestones: [
      milestone("Cutoff"),
      payDateMilestone,
      milestone("Journal", { side: "after", days: 1 }),
    ],
  });
  const result = await data.addLegalEntity({
    belongsTo: "internal",
    legalName: "Busy Ltd",
    country: "GB",
    region: null,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    firstPayGroup: { ...monthlyPayGroup, milestoneSetId },
  });
  if (!result.ok) throw new Error(result.failure);
  const [monthly] = await data.listPayGroups(result.value.id);
  return monthly!.id;
}

/** The chosen Pay group's pane. */
const pane = () => screen.findByRole("region", { name: "Selected pay group" });

/** The header's details, by label, once the page's title shows. */
async function details(title: string) {
  const heading = await within(await pane()).findByRole("heading", {
    name: title,
  });
  const header = heading.closest("header")!;
  return Object.fromEntries(
    [...header.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling!.textContent,
    ]),
  );
}

/** The Schedules grid, once it shows. */
const grid = async () =>
  within(await pane()).findByRole("table", { name: "Schedules" });

/** The grid's column headings. */
async function columns() {
  return within(await grid())
    .getAllByRole("columnheader")
    .map((heading) => heading.textContent);
}

/** The grid's rows, below its headings. */
async function rows() {
  return within(await grid())
    .getAllByRole("row")
    .slice(1);
}

/** The Pay period each row is for. */
async function periods() {
  return (await rows()).map(
    (row) => row.querySelector("[data-pay-period]")!.textContent,
  );
}

describe("/schedules/:payGroupId", () => {
  it("heads the page with the Pay group, its Legal Entity, its Pay dates' structure and its Milestone set's latest version", async () => {
    renderAt(`/schedules/${recipherMonthly}`, data);

    expect(await details("Monthly salaried")).toEqual({
      "Legal entity": "Recipher Ltd",
      "Pay dates": "Monthly · paid on the last day of the period",
      "Milestone set": "Monthly (internal), version 1",
    });
  });

  it("names the set a Pay group names, at its latest version", async () => {
    const busy = await addBusyMonthly();
    renderAt(`/schedules/${busy}`, data);

    expect((await details("Monthly"))["Milestone set"]).toBe(
      "Busy monthly, version 2",
    );
  });

  it("has Schedules, Generations and Changes tabs, keeping the list's query, on Schedules", async () => {
    renderAt(`/schedules/${recipherMonthly}?q=recipher`, data);

    const tabs = within(
      await within(await pane()).findByRole("navigation", {
        name: "Pay group",
      }),
    ).getAllByRole("link");
    expect(
      tabs.map((tab) => [tab.textContent, tab.getAttribute("href")]),
    ).toEqual([
      ["Schedules", `/schedules/${recipherMonthly}?q=recipher`],
      ["Generations", `/schedules/${recipherMonthly}/generations?q=recipher`],
      ["Changes", `/schedules/${recipherMonthly}/changes?q=recipher`],
    ]);
    expect(tabs[0]).toHaveAttribute("aria-current", "page");
  });

  it("says there are no Generations yet, on its Generations tab", async () => {
    renderAt(`/schedules/${recipherMonthly}/generations`, data);

    expect(
      await within(await pane()).findByText("No generations yet."),
    ).toBeVisible();
    expect(
      within(await pane()).getByRole("link", { name: "Generations" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("says there are no Changes yet, on its Changes tab", async () => {
    renderAt(`/schedules/${recipherMonthly}/changes`, data);

    expect(
      await within(await pane()).findByText("No changes yet."),
    ).toBeVisible();
  });

  it("grids a Monthly Pay group's periods, from this month's to next year's last, by the version's Milestones, the Pay date shaded", async () => {
    const busy = await addBusyMonthly();
    renderAt(`/schedules/${busy}`, data);

    expect(await columns()).toEqual([
      "Status",
      "Chosen",
      "Pay period",
      "Cutoff",
      "Pay date",
      "Journal",
    ]);
    expect(
      within(await grid()).getByRole("columnheader", { name: "Pay date" }),
    ).toHaveAttribute("data-pay-date");
    expect(await periods()).toEqual([
      "Dec 2026",
      "Jan 2027",
      "Feb 2027",
      "Mar 2027",
      "Apr 2027",
      "May 2027",
      "Jun 2027",
      "Jul 2027",
      "Aug 2027",
      "Sep 2027",
      "Oct 2027",
      "Nov 2027",
      "Dec 2027",
    ]);
  });

  it("greys every period, with no Schedule and blank dates", async () => {
    const busy = await addBusyMonthly();
    renderAt(`/schedules/${busy}`, data);

    for (const row of await rows()) {
      const cells = within(row).getAllByRole("cell");
      expect(cells[0]).toHaveTextContent("No schedule");
      expect(row).toHaveAttribute("data-status", "none");
      expect(cells.slice(3).map((cell) => cell.textContent)).toEqual([
        "",
        "",
        "",
      ]);
    }
  });

  it("grids a Weekly Pay group's periods, counted from its Period start, from this week's to the last starting next year", async () => {
    renderAt(`/schedules/${recipherWeekly}`, data);

    expect(await columns()).toEqual([
      "Status",
      "Chosen",
      "Pay period",
      "Pay date",
    ]);
    const shown = await periods();
    expect(shown).toHaveLength(56);
    expect(shown.slice(0, 3)).toEqual([
      "7–13 Dec 2026",
      "14–20 Dec 2026",
      "21–27 Dec 2026",
    ]);
    expect(shown.slice(-2)).toEqual([
      "20–26 Dec 2027",
      "27 Dec 2027 – 2 Jan 2028",
    ]);
  });

  it("starts at the period containing today in UTC", async () => {
    // Still 31 December in New York.
    vi.setSystemTime(new Date("2027-01-01T04:30:00Z"));
    renderAt(`/schedules/${recipherMonthly}`, data);

    const shown = await periods();
    expect(shown[0]).toBe("Jan 2027");
    expect(shown.at(-1)).toBe("Dec 2028");
  });

  it.each(["01KJ4M8Z2B3W5Q6R7T8V9PG999", "not-an-id"])(
    "is not found for %s",
    async (id) => {
      renderAt(`/schedules/${id}`, data);

      expect(
        await within(await pane()).findByRole("heading", {
          name: "Pay group not found",
        }),
      ).toBeVisible();
    },
  );
});
