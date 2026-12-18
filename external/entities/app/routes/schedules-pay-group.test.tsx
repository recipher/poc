import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Country } from "@poc/ui/lib/countries";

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
import { addSchedulablePayGroup, holdCountryYears } from "../test/schedules";
import { ukPayrollTeam } from "../test/operations-teams.ts";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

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
/**
 * Acme Construction Ltd's seeded Monthly, which the seed gives no
 * Schedules (it gives Recipher Ltd's Monthly salaried some).
 */
const acmeMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG004";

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
  operationsTeam: false,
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
    operationsTeamId: ukPayrollTeam,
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
    renderAt(`/schedules/${acmeMonthly}`, data);

    expect(await details("Monthly")).toEqual({
      "Legal entity": "Acme Construction Ltd",
      "Pay dates": "Monthly · paid on the last day of the period",
      "Milestone set": "Monthly (external), version 2",
    });
  });

  it("links its Legal Entity, its Pay group by its Pay dates, and its Milestone set", async () => {
    renderAt(`/schedules/${acmeMonthly}`, data);
    const header = (
      await within(await pane()).findByRole("heading", { name: "Monthly" })
    ).closest("header")!;
    const link = (name: string) =>
      within(header).getByRole("link", { name }).getAttribute("href");

    const legalEntity = link("Acme Construction Ltd");
    expect(legalEntity).toMatch(/^\/entities\/[0-9A-Z]{26}$/);
    expect(link("Monthly · paid on the last day of the period")).toBe(
      `${legalEntity}#pay-group-${acmeMonthly}`,
    );
    expect(link("Monthly (external), version 2")).toMatch(
      /^\/milestones\/[0-9A-Z]{26}$/,
    );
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
    renderAt(`/schedules/${acmeMonthly}/generations`, data);

    expect(
      await within(await pane()).findByText("No generations yet."),
    ).toBeVisible();
    expect(
      within(await pane()).getByRole("link", { name: "Generations" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("says no Changes are recorded yet, on its Changes tab", async () => {
    renderAt(`/schedules/${acmeMonthly}/changes`, data);

    expect(
      await within(await pane()).findByText("No changes recorded yet"),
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
      "Timesheet cutoff",
      "Payroll run",
      "Approval",
      "Funding",
      "Pay date",
      "Payslips issued",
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
    renderAt(`/schedules/${acmeMonthly}`, data);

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

describe("/schedules/:payGroupId/changes", () => {
  afterEach(async () => {
    // A Schedule holds its Milestone set's version, which goes next.
    await owner.deleteFrom("schedules").execute();
  });

  /** Moves the Payroll provider `payrollProviderId` to `country`. */
  async function movePayrollProvider(
    payrollProviderId: string,
    country: Country,
  ) {
    await owner
      .updateTable("payrollProviders")
      .set({ country })
      .where("id", "=", payrollProviderId)
      .execute();
  }

  /** Approves every Draft of the Pay group, through the data. */
  async function approveAll(payGroupId: string) {
    const ids = (await data.listSchedules(payGroupId)).flatMap(({ draft }) =>
      draft ? [draft.id] : [],
    );
    const approved = await data.approveSchedules(payGroupId, ids);
    if (!approved.ok) throw new Error(approved.failure);
  }

  /** Each Change, newest first: its heading, then its fields' lines. */
  async function changes() {
    const list = await within(await pane()).findByRole("list", {
      name: "Changes",
    });
    return within(list)
      .getAllByRole("listitem")
      .filter((item) => item.parentElement === list)
      .map((item) => [
        item.querySelector("header")!.textContent,
        ...[...item.querySelectorAll("dt")].map(
          (label) =>
            `${label.textContent}: ${label.nextElementSibling!.textContent}`,
        ),
      ]);
  }

  it("lists generated Changes newest first across periods, each headed by its period, with its dates before and after", async () => {
    const { payGroupId, payrollProviderId } = await addSchedulablePayGroup(
      owner,
      data,
      "HU",
    );
    await holdCountryYears(owner, "HU", { 2026: {}, 2027: {} });
    await holdCountryYears(owner, "RO", {
      2026: { Midwinter: "2026-12-29" },
      2027: {},
    });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-01-01",
    });
    await movePayrollProvider(payrollProviderId, "RO");
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });

    renderAt(`/schedules/${payGroupId}/changes`, data);

    expect(await changes()).toEqual([
      [
        "GeneratedDec 2026Alice",
        "Funding: Tue 29 Dec → Mon 28 Dec",
        "Pay date: Thu 31 Dec → Thu 31 Dec",
      ],
      ["GeneratedJan 2027Alice", "Funding: Wed 27 Jan", "Pay date: Fri 29 Jan"],
      ["GeneratedDec 2026Alice", "Funding: Tue 29 Dec", "Pay date: Thu 31 Dec"],
    ]);
  });

  it("names an approved Change's version, with the Superseded one's dates before", async () => {
    const { payGroupId, payrollProviderId } = await addSchedulablePayGroup(
      owner,
      data,
      "GR",
    );
    await holdCountryYears(owner, "GR", { 2026: {} });
    await holdCountryYears(owner, "LU", { 2026: { Midwinter: "2026-12-29" } });
    const december = { from: "2026-12-01", to: "2026-12-01" };
    await data.generateSchedules(regularCycleOf(payGroupId), december);
    await approveAll(payGroupId);
    await movePayrollProvider(payrollProviderId, "LU");
    await data.generateSchedules(regularCycleOf(payGroupId), december);
    await approveAll(payGroupId);

    renderAt(`/schedules/${payGroupId}/changes`, data);

    expect(await changes()).toEqual([
      [
        "ApprovedDec 2026Alice",
        "Version: 1 → 2",
        "Funding: Tue 29 Dec → Mon 28 Dec",
        "Pay date: Thu 31 Dec → Thu 31 Dec",
      ],
      ["GeneratedDec 2026Alice", "Funding: Mon 28 Dec", "Pay date: Thu 31 Dec"],
      [
        "ApprovedDec 2026Alice",
        "Version: 1",
        "Funding: Tue 29 Dec",
        "Pay date: Thu 31 Dec",
      ],
      ["GeneratedDec 2026Alice", "Funding: Tue 29 Dec", "Pay date: Thu 31 Dec"],
    ]);
  });

  it("reads a discarded Change's reason, its Draft's dates going to none", async () => {
    const { payGroupId, payrollProviderId } = await addSchedulablePayGroup(
      owner,
      data,
      "CY",
    );
    await holdCountryYears(owner, "CY", { 2026: {} });
    await holdCountryYears(owner, "LT", { 2026: { Midwinter: "2026-12-29" } });
    const december = { from: "2026-12-01", to: "2026-12-01" };
    await data.generateSchedules(regularCycleOf(payGroupId), december);
    await approveAll(payGroupId);
    await movePayrollProvider(payrollProviderId, "LT");
    await data.generateSchedules(regularCycleOf(payGroupId), december);
    await movePayrollProvider(payrollProviderId, "CY");
    await data.generateSchedules(regularCycleOf(payGroupId), december);

    renderAt(`/schedules/${payGroupId}/changes`, data);

    expect((await changes())[0]).toEqual([
      "DiscardedDec 2026AliceMatched Live",
      "Funding: Mon 28 Dec → —",
      "Pay date: Thu 31 Dec → —",
    ]);
  });
});

describe("an Archived Pay group's page", () => {
  afterEach(async () => {
    // A Schedule holds its Milestone set's version, which goes next.
    await owner.deleteFrom("schedules").execute();
  });

  /**
   * A Pay group in `country` with Dec 2026 Live and Drafts for Jan and
   * Feb 2027, beside another Pay group of its Legal Entity: their ids.
   */
  async function liveAndDrafts(country: Country) {
    const { legalEntityId, payGroupId, milestoneSetId } =
      await addSchedulablePayGroup(owner, data, country);
    await data.addPayGroup(legalEntityId, {
      ...monthlyPayGroup,
      name: "Second",
      milestoneSetId,
    });
    await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2026-12-01",
      to: "2027-02-01",
    });
    const [december] = await data.listSchedules(payGroupId);
    await data.approveSchedules(payGroupId, [december!.draft!.id]);
    return { legalEntityId, payGroupId };
  }

  /** Expects the page read-only: Live still shown, nothing to act on. */
  async function expectReadOnly(why: string) {
    expect(await within(await pane()).findByText(why)).toBeVisible();
    const [december, january] = await rows();
    expect(december).toHaveAttribute("data-status", "live");
    expect(january).toHaveAttribute("data-status", "none");
    expect(within(await grid()).queryAllByRole("checkbox")).toEqual([]);
    for (const action of [/Generate/, /Approve/, /Discard/]) {
      expect(within(await pane()).queryByRole("link", { name: action })).toBe(
        null,
      );
      expect(
        within(await pane()).queryByRole("button", { name: action }),
      ).toBeNull();
    }
  }

  it("shows its Live Schedules read-only, saying why, its Changes still read", async () => {
    const { legalEntityId, payGroupId } = await liveAndDrafts("MT");
    await data.archivePayGroup(legalEntityId, payGroupId);
    renderAt(`/schedules/${payGroupId}`, data);

    await expectReadOnly(
      "Archived: its live schedules stay readable. Restore it to generate.",
    );

    fireEvent.click(
      within(await pane()).getByRole("link", { name: "Changes" }),
    );
    expect(
      await within(await pane()).findAllByText(/Pay group archived/),
    ).toHaveLength(2);
  });

  it("is read-only once its Legal Entity is Archived, saying so", async () => {
    const { legalEntityId, payGroupId } = await liveAndDrafts("IS");
    await data.archiveLegalEntity(legalEntityId);
    renderAt(`/schedules/${payGroupId}`, data);

    await expectReadOnly(
      "Its legal entity is archived: its live schedules stay readable. Restore it to generate.",
    );
  });
});
