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
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules";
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
/** Northgate Payroll Services, a seeded Payroll provider in GB. */
const northgatePayroll = "01KJ4M8Z2B3W5Q6R7T8V9PP003";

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
 * Pay group's id. It names `payrollProviderId` as its own, if given, else
 * follows Busy Ltd's, Recipher Payroll.
 */
async function addBusyMonthly(payrollProviderId: string | null = null) {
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
    firstPayGroup: { ...monthlyPayGroup, milestoneSetId, payrollProviderId },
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

/** The Schedules timeline, once it shows. */
const timeline = async () =>
  within(await pane()).findByRole("table", { name: "Schedules" });

/** The timeline's column headings. */
async function columns() {
  return within(await timeline())
    .getAllByRole("columnheader")
    .map((heading) => heading.textContent);
}

/** The timeline's Schedule rows, below its headings and month headings. */
async function rows() {
  return within(await timeline())
    .getAllByRole("row")
    .filter((row) => row.querySelector("[data-pay-period]"));
}

/** The Pay period each row is for. */
async function periods() {
  return (await rows()).map(
    (row) => row.querySelector("[data-pay-period] [data-label]")!.textContent,
  );
}

/**
 * The timeline as it reads: each month's heading, then each of its rows'
 * Pay date, Cycle, Pay period and Milestones.
 */
async function timelineText() {
  return within(await timeline())
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      row.hasAttribute("data-month")
        ? row.textContent
        : [
            row.querySelector("[data-pay-on]")!.textContent,
            row.querySelector("[data-cycle]")!.textContent,
            row.querySelector("[data-pay-period] [data-label]")!.textContent,
            row.querySelector("[data-milestones]")!.textContent,
          ].join(" | "),
    );
}

/** Turns on Periods without a schedule. */
async function showPeriodsWithoutASchedule() {
  fireEvent.click(
    await within(await pane()).findByRole("switch", {
      name: "Periods without a schedule",
    }),
  );
}

describe("/schedules/:payGroupId", () => {
  it("heads the page with its Legal Entity and its name, then its Legal Entity, whom that belongs to, its Payroll provider, its Operations team, its Pay dates' structure and its Milestone set's latest version", async () => {
    renderAt(`/schedules/${acmeMonthly}`, data);

    expect(await details("Acme Construction Ltd Monthly")).toEqual({
      "Legal entity": "Acme Construction Ltd",
      "Belongs to": "Acme Construction",
      "Payroll provider": "Northgate Payroll Services",
      "Operations team": "UK Payroll Team",
      "Pay dates": "Monthly · paid on the last day of the period",
      "Milestone set": "Monthly (external), version 2",
    });
  });

  it("lists its header's details in order", async () => {
    renderAt(`/schedules/${acmeMonthly}`, data);

    expect(Object.keys(await details("Acme Construction Ltd Monthly"))).toEqual(
      [
        "Legal entity",
        "Belongs to",
        "Payroll provider",
        "Operations team",
        "Pay dates",
        "Milestone set",
      ],
    );
  });

  it("names an Internal Legal Entity's as Internal, and the Pay group's own Payroll provider over its Legal Entity's", async () => {
    const busy = await addBusyMonthly(northgatePayroll);
    renderAt(`/schedules/${busy}`, data);

    expect(await details("Busy Ltd Monthly")).toMatchObject({
      "Belongs to": "Internal",
      "Payroll provider": "Northgate Payroll Services",
    });
  });

  it("links its Legal Entity, its Pay group by its Pay dates, and its Milestone set", async () => {
    renderAt(`/schedules/${acmeMonthly}`, data);
    const header = (
      await within(await pane()).findByRole("heading", {
        name: "Acme Construction Ltd Monthly",
      })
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

  it("links to its Pay runs in Track", async () => {
    renderAt(`/schedules/${acmeMonthly}`, data, {
      shellOrigin: "https://shell.example",
    });
    const header = (
      await within(await pane()).findByRole("heading", {
        name: "Acme Construction Ltd Monthly",
      })
    ).closest("header")!;

    const link = within(header).getByRole("link", {
      name: "Pay runs in Track",
    });
    expect(link).toHaveAttribute(
      "href",
      `https://shell.example/track/pay-groups/${acmeMonthly}`,
    );
    expect(link).toHaveAttribute("target", "_top");
  });

  it("has no Generate of its own, the App header's being the way in", async () => {
    renderAt(`/schedules/${acmeMonthly}`, data);

    const header = (
      await within(await pane()).findByRole("heading", {
        name: "Acme Construction Ltd Monthly",
      })
    ).closest("header")!;
    expect(within(header).queryByRole("link", { name: /Generate/ })).toBeNull();
    expect(
      screen.getByRole("link", { name: "Generate schedules" }),
    ).toBeVisible();
  });

  it("names the set a Pay group names, at its latest version", async () => {
    const busy = await addBusyMonthly();
    renderAt(`/schedules/${busy}`, data);

    expect((await details("Busy Ltd Monthly"))["Milestone set"]).toBe(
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

  describe("its timeline", () => {
    afterEach(async () => {
      // A Schedule holds its Milestone set's version, which goes next.
      await owner.deleteFrom("schedules").execute();
    });

    /** Approves every Draft of the Pay group, through the data. */
    async function approveAll(payGroupId: string) {
      const ids = (await data.listSchedules(payGroupId)).flatMap(({ draft }) =>
        draft ? [draft.id] : [],
      );
      const approved = await data.approveSchedules(payGroupId, ids);
      if (!approved.ok) throw new Error(approved.failure);
    }

    it("has a column each for the status, choosing, Pay date, Cycle, Schedule and Milestones", async () => {
      const busy = await addBusyMonthly();
      renderAt(`/schedules/${busy}`, data);

      expect(await columns()).toEqual([
        "Status",
        "Chosen",
        "Pay date",
        "Cycle",
        "Schedule",
        "Milestones",
      ]);
    });

    it("has a Cycles strip with the Regular cycle's chip, in its swatch", async () => {
      const busy = await addBusyMonthly();
      renderAt(`/schedules/${busy}`, data);

      const strip = await within(await pane()).findByRole("list", {
        name: "Cycles",
      });
      const chips = within(strip).getAllByRole("listitem");
      expect(chips.map((chip) => chip.textContent)).toEqual(["Regular"]);
      expect(chips[0]!.querySelector("[aria-hidden]")).toHaveClass(
        "bg-indigo-600",
      );
    });

    it("lists each Schedule by its Pay date, grouped by the Pay date's month, its Milestones a chain", async () => {
      // Paid 5 days after the period ends, so each period's Pay date is
      // in the month after it. Dec 2026 goes Live; Jan 2027 is a Draft.
      const { payGroupId } = await addSchedulablePayGroup(owner, data, "EE");
      await owner
        .updateTable("payGroups")
        .set({ ruleKind: "days-after-end", ruleDays: 5 })
        .where("id", "=", payGroupId)
        .execute();
      await holdCountryYears(owner, "EE", { 2026: {}, 2027: {} });
      await data.generateSchedules(regularCycleOf(payGroupId), {
        from: "2026-12-01",
        to: "2026-12-01",
      });
      await approveAll(payGroupId);
      await data.generateSchedules(regularCycleOf(payGroupId), {
        from: "2027-01-01",
        to: "2027-01-01",
      });

      renderAt(`/schedules/${payGroupId}`, data);

      expect(await timelineText()).toEqual([
        "January 2027",
        "Tue 5 Jan | Regular | Dec 2026 | Funding Fri 1 Jan→Pay date Tue 5 Jan",
        "February 2027",
        "Fri 5 Feb | Regular | Jan 2027 | Funding Wed 3 Feb→Pay date Fri 5 Feb",
      ]);
      const [december, january] = await rows();
      expect(december).toHaveAttribute("data-status", "live");
      expect(january).toHaveAttribute("data-status", "draft");
    });

    it("leaves out the periods without a schedule until Periods without a schedule is on, then lists them by their last day, blank", async () => {
      const { payGroupId } = await addSchedulablePayGroup(owner, data, "LV");
      await holdCountryYears(owner, "LV", { 2026: {}, 2027: {} });
      await data.generateSchedules(regularCycleOf(payGroupId), {
        from: "2026-12-01",
        to: "2026-12-01",
      });

      renderAt(`/schedules/${payGroupId}`, data);

      expect(await periods()).toEqual(["Dec 2026"]);
      expect(
        within(await pane()).getByRole("switch", {
          name: "Periods without a schedule",
        }),
      ).not.toBeChecked();

      await showPeriodsWithoutASchedule();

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
      expect((await timelineText()).slice(0, 6)).toEqual([
        "December 2026",
        "Thu 31 Dec | Regular | Dec 2026 | Funding Tue 29 Dec→Pay date Thu 31 Dec",
        "January 2027",
        " | Regular | Jan 2027 | ",
        "February 2027",
        " | Regular | Feb 2027 | ",
      ]);
      const [, january] = await rows();
      expect(january).toHaveAttribute("data-status", "none");
      expect(within(january!).getAllByRole("cell")[0]).toHaveTextContent(
        "No schedule",
      );
    });

    /**
     * Adds a Pay group in `country` with a Quarterly Supplementary cycle,
     * "Quarterly bonus", and generates December's Regular Draft and the
     * cycle's Oct – Dec 2026. Their ids.
     */
    async function addWithQuarterlyBonus(country: Country) {
      const added = await addSchedulablePayGroup(owner, data, country);
      await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
      const bonus = await addSupplementaryCycle(owner, data, added, {
        name: "Quarterly bonus",
      });
      await data.generateSchedules(regularCycleOf(added.payGroupId), {
        from: "2026-12-01",
        to: "2026-12-01",
      });
      await data.generateSchedules(bonus.cycle, {
        from: "2026-10-01",
        to: "2026-10-01",
      });
      return { ...added, ...bonus };
    }

    /** The Cycles strip's chip of the cycle `name`. */
    async function chip(name: string) {
      const strip = await within(await pane()).findByRole("list", {
        name: "Cycles",
      });
      return within(strip).getByRole("button", { name });
    }

    it("lists a Supplementary cycle's Schedules beside the Regular cycle's, each tagged by its cycle in its own swatch", async () => {
      const { payGroupId } = await addWithQuarterlyBonus("MT");

      renderAt(`/schedules/${payGroupId}`, data);

      expect(await timelineText()).toEqual([
        "December 2026",
        "Thu 31 Dec | Regular | Dec 2026 | Funding Tue 29 Dec→Pay date Thu 31 Dec",
        "Thu 31 Dec | Quarterly bonus | Oct – Dec 2026 | Funding Tue 29 Dec→Pay date Thu 31 Dec",
      ]);
      const [, bonus] = await rows();
      expect(bonus!.querySelector("[data-swatch]")).toHaveClass(
        "bg-orange-500",
      );
      expect(bonus).toHaveAttribute("data-status", "draft");
      expect(
        (await chip("Quarterly bonus")).querySelector("[aria-hidden]"),
      ).toHaveClass("bg-orange-500");
    });

    it("shows and hides a cycle's Schedules with its chip", async () => {
      const { payGroupId } = await addWithQuarterlyBonus("MT");
      renderAt(`/schedules/${payGroupId}`, data);

      const bonus = await chip("Quarterly bonus");
      expect(bonus).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(bonus);

      expect(bonus).toHaveAttribute("aria-pressed", "false");
      expect(await periods()).toEqual(["Dec 2026"]);

      fireEvent.click(await chip("Regular"));
      fireEvent.click(bonus);

      expect(await periods()).toEqual(["Oct – Dec 2026"]);
    });

    /** The list of days with dates from more than one cycle, if shown. */
    const clashList = async () =>
      within(await pane()).queryByRole("region", {
        name: /from more than one cycle/,
      });

    it("lists the days with dates from more than one cycle above the views, each naming its Schedules and Milestones, and marks their chips", async () => {
      const { payGroupId } = await addWithQuarterlyBonus("MT");
      renderAt(`/schedules/${payGroupId}`, data);
      await timeline();

      const list = (await clashList())!;
      expect(list).toHaveAccessibleName(
        "2 days have dates from more than one cycle",
      );
      expect(
        within(list)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual([
        "Tue 29 Dec 2026: Regular Dec 2026 Funding, Quarterly bonus Oct – Dec 2026 Funding",
        "Thu 31 Dec 2026: Regular Dec 2026 Pay date, Quarterly bonus Oct – Dec 2026 Pay date",
      ]);
      for (const row of await rows()) {
        expect(
          [...row.querySelectorAll("[data-milestone]")].map((chip) =>
            chip.hasAttribute("data-clash"),
          ),
        ).toEqual([true, true]);
      }
    });

    it("counts only the cycles shown as clashing", async () => {
      const { payGroupId } = await addWithQuarterlyBonus("MT");
      renderAt(`/schedules/${payGroupId}`, data);
      await timeline();
      expect(await clashList()).not.toBeNull();

      fireEvent.click(await chip("Quarterly bonus"));

      expect(await clashList()).toBeNull();
      const [regular] = await rows();
      expect(regular!.querySelector("[data-clash]")).toBeNull();
    });

    it("shows every cycle shown on Month and Year, each Schedule by its cycle, clashes marked", async () => {
      const { payGroupId } = await addWithQuarterlyBonus("MT");
      renderAt(`/schedules/${payGroupId}`, data);
      await timeline();
      const views = within(
        within(await pane()).getByRole("group", { name: "View" }),
      );

      fireEvent.click(views.getByRole("button", { name: "Month" }));
      const payDay = within(
        within(await pane()).getByRole("group", { name: "Thu 31 Dec 2026" }),
      );
      const chips = payDay
        .getAllByRole("button")
        .filter((button) => button.hasAttribute("data-tone"));
      expect(
        chips.map((each) => [
          each
            .querySelector("[data-swatch]")!
            .className.match(/bg-\w+-\d+/)![0],
          each.hasAttribute("data-clash"),
        ]),
      ).toEqual([
        ["bg-indigo-600", true],
        ["bg-orange-500", true],
      ]);
      expect(await clashList()).not.toBeNull();

      // Month follows the chips.
      fireEvent.click(await chip("Quarterly bonus"));
      expect(
        within(
          within(await pane()).getByRole("group", { name: "Thu 31 Dec 2026" }),
        )
          .getAllByRole("button")
          .filter((button) => button.hasAttribute("data-tone"))
          .map((each) => each.hasAttribute("data-clash")),
      ).toEqual([false]);
      fireEvent.click(await chip("Quarterly bonus"));

      fireEvent.click(views.getByRole("button", { name: "Year" }));
      const october = within(
        within(await pane()).getByRole("group", { name: "October 2026" }),
      );
      expect(october.getByRole("listitem")).toHaveTextContent(
        "Quarterly bonus Oct – Dec 2026",
      );
      expect(
        within(await pane()).getByRole("button", { name: "Thu 31 Dec 2026" }),
      ).toHaveAttribute("data-clash");
    });

    it("opens the List on a Supplementary cycle's period chosen in a calendar", async () => {
      const { payGroupId } = await addWithQuarterlyBonus("MT");
      renderAt(`/schedules/${payGroupId}`, data);
      await timeline();

      fireEvent.click(
        within(
          within(await pane()).getByRole("group", { name: "View" }),
        ).getByRole("button", { name: "Month" }),
      );
      fireEvent.click(
        within(
          within(await pane()).getByRole("group", { name: "Thu 31 Dec 2026" }),
        )
          .getAllByRole("button")
          .filter((button) => button.hasAttribute("data-tone"))[1]!,
      );

      const [, bonus] = await rows();
      expect(bonus).toHaveAttribute("data-focused");
      expect(bonus).toHaveTextContent("Quarterly bonus");
    });

    it("opens a Supplementary cycle's panel from its chip, read-only, linking to it on its Legal Entity's Supplementary cycles tab", async () => {
      const { payGroupId, legalEntityId, cycleId, milestoneSetId } =
        await addWithQuarterlyBonus("MT");
      renderAt(`/schedules/${payGroupId}`, data);

      fireEvent.click(
        await within(await pane()).findByRole("button", {
          name: "Quarterly bonus settings",
        }),
      );

      const panel = await screen.findByRole("dialog", {
        name: "Quarterly bonus",
      });
      const set = await data.findMilestoneSet(milestoneSetId!);
      expect(panel).toHaveTextContent(
        `Quarterly from Thu 1 Jan 2026 · paid on the last day of the period`,
      );
      expect(panel).toHaveTextContent(`Milestone set: ${set!.name}`);
      expect(
        within(panel).getByRole("link", { name: "Open on its legal entity" }),
      ).toHaveAttribute(
        "href",
        `/entities/${legalEntityId}/supplementary-cycles#supplementary-cycle-${cycleId}`,
      );
      expect(within(panel).queryByRole("button")).not.toBeInTheDocument();
    });

    it("leaves out an Archived Supplementary cycle and its Schedules until Show archived, then shows them read-only, marked Archived", async () => {
      const { legalEntityId, payGroupId, cycleId } =
        await addWithQuarterlyBonus("MT");
      await owner
        .updateTable("schedules")
        .set({
          state: "live",
          number: 1,
          approvedAt: new Date(),
          approvedBy: { id: "auth0|alice", name: "Alice", email: "a@b.c" },
        })
        .where("supplementaryCycleId", "=", cycleId)
        .execute();
      await data.archiveSupplementaryCycle(legalEntityId, payGroupId, cycleId);
      renderAt(`/schedules/${payGroupId}`, data);

      expect(await periods()).toEqual(["Dec 2026"]);
      const strip = await within(await pane()).findByRole("list", {
        name: "Cycles",
      });
      expect(
        within(strip)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual(["Regular"]);

      fireEvent.click(
        within(await pane()).getByRole("switch", { name: "Show archived" }),
      );

      expect(await periods()).toEqual(["Dec 2026", "Oct – Dec 2026"]);
      const [, bonus] = await rows();
      expect(bonus).toHaveAttribute("data-status", "live");
      expect(
        within(bonus!.querySelector<HTMLElement>("[data-cycle]")!).getByText(
          "Archived",
        ),
      ).toBeInTheDocument();
      expect(within(bonus!).queryByRole("checkbox")).toBeNull();
      expect(
        within(strip)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual(["Regular", "Quarterly bonusArchived"]);
      // Its periods without a schedule stay out: nothing more is made for it.
      await showPeriodsWithoutASchedule();
      expect(
        (await rows()).filter((row) =>
          row
            .querySelector("[data-cycle]")!
            .textContent!.startsWith("Quarterly"),
        ),
      ).toHaveLength(1);
    });

    it("lists a Weekly Pay group's periods, counted from its Period start, from this week's to the last starting next year", async () => {
      renderAt(`/schedules/${recipherWeekly}`, data);
      await showPeriodsWithoutASchedule();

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
      await showPeriodsWithoutASchedule();

      const shown = await periods();
      expect(shown[0]).toBe("Jan 2027");
      expect(shown.at(-1)).toBe("Dec 2028");
    });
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

  it("heads a Supplementary cycle's Changes by its cycle and period, beside the Regular cycle's", async () => {
    const added = await addSchedulablePayGroup(owner, data, "MT");
    await holdCountryYears(owner, "MT", { 2026: {}, 2027: {} });
    const { cycle } = await addSupplementaryCycle(owner, data, added, {
      name: "Quarterly bonus",
    });
    await data.generateSchedules(regularCycleOf(added.payGroupId), {
      from: "2026-12-01",
      to: "2026-12-01",
    });
    await data.generateSchedules(cycle, {
      from: "2026-10-01",
      to: "2026-10-01",
    });

    renderAt(`/schedules/${added.payGroupId}/changes`, data);

    expect(await changes()).toEqual([
      [
        "GeneratedQuarterly bonus · Oct – Dec 2026Alice",
        "Funding: Tue 29 Dec",
        "Pay date: Thu 31 Dec",
      ],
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
    await showPeriodsWithoutASchedule();
    const [december, january] = await rows();
    expect(december).toHaveAttribute("data-status", "live");
    expect(january).toHaveAttribute("data-status", "none");
    expect(within(await timeline()).queryAllByRole("checkbox")).toEqual([]);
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
