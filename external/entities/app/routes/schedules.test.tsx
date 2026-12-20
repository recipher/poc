import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { monthlyPayGroup } from "../test/pay-groups";
import { recipherPayroll } from "../test/payroll-providers";
import { location, renderAt } from "../test/render";
import { addSchedulablePayGroup, holdCountryYears } from "../test/schedules";
import { ukPayrollTeam } from "../test/operations-teams.ts";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// The tests add and Archive Legal Entities and Pay groups, so they get
// their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

const recipherMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG001";

/** The list column, once it shows. */
const list = () => screen.findByRole("region", { name: "Schedules" });

/**
 * The Legal Entities the list shows, each by its legal name with its Pay
 * groups' names beneath it.
 */
async function shown() {
  const legalEntities = within(
    await within(await list()).findByRole("list", { name: "Legal Entities" }),
  ).getAllByRole("listitem", { name: /./ });
  return legalEntities.map((legalEntity) => ({
    legalName: legalEntity.getAttribute("aria-label"),
    payGroups: within(legalEntity)
      .getAllByRole("link")
      .map((link) => link.textContent),
  }));
}

/** Adds an Internal Legal Entity in GB with a Monthly Pay group: its id. */
async function addLegalEntity(legalName: string) {
  const result = await data.addLegalEntity({
    belongsTo: "internal",
    legalName,
    country: "GB",
    region: null,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: monthlyPayGroup,
  });
  if (!result.ok) throw new Error(result.failure);
  return result.value.id;
}

describe("/schedules", () => {
  it("lists the Legal Entities by legal name, each with its flag and its Pay groups nested beneath, by name", async () => {
    renderAt("/schedules?q=acme", data);

    // In the database's collation, as the Legal Entities list sorts them.
    expect(await shown()).toEqual([
      { legalName: "Acme Construction Ireland Ltd", payGroups: ["Weekly"] },
      {
        legalName: "Acme Construction Ltd",
        payGroups: ["Fortnightly site staff", "Monthly"],
      },
      {
        legalName: "Acme Construction (Scotland) Ltd",
        payGroups: ["Monthly"],
      },
    ]);
    const ireland = within(await list()).getByRole("listitem", {
      name: "Acme Construction Ireland Ltd",
    });
    expect(
      await within(ireland).findByRole("img", { name: "Ireland" }),
    ).toBeVisible();
  });

  it("says how far each Pay group's Live Schedules run", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
    try {
      const live = await addSchedulablePayGroup(owner, data, "FR");
      const none = await addSchedulablePayGroup(owner, data, "FR");
      await holdCountryYears(owner, "FR", { 2026: {}, 2027: {} });
      await data.generateSchedules(regularCycleOf(live.payGroupId), {
        from: "2026-12-01",
        to: "2027-02-01",
      });
      const [december, january] = await data.listSchedules(live.payGroupId);
      await data.approveSchedules(live.payGroupId, [
        december!.draft!.id,
        january!.draft!.id,
      ]);
      renderAt("/schedules?q=payroll", data);

      for (const [{ legalEntityId }, says] of [
        [live, "Live to 31 Jan 2027"],
        [none, "No live schedules"],
      ] as const) {
        const { legalName } = (await data.findLegalEntity(legalEntityId))!;
        const listed = within(await list()).getByRole("listitem", {
          name: legalName,
        });
        expect(within(listed).getByText(says)).toBeVisible();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("labels its column Schedules, its Sections link live and current", async () => {
    renderAt("/schedules", data);

    expect(
      await screen.findByRole("region", { name: "Schedules" }),
    ).toBeVisible();
    const strip = await screen.findByRole("navigation", { name: "Sections" });
    const live = within(strip).getByRole("link", { name: "Schedules" });
    expect(live).toHaveAttribute("href", "/schedules");
    expect(live).toHaveAttribute("aria-current", "page");
  });

  it("links each Pay group to its page, keeping the query", async () => {
    renderAt("/schedules?q=recipher", data);

    const recipher = within(await list()).getByRole("listitem", {
      name: "Recipher Ltd",
    });
    expect(
      within(recipher).getByRole("link", { name: "Monthly salaried" }),
    ).toHaveAttribute("href", `/schedules/${recipherMonthly}?q=recipher`);
  });

  it("marks the chosen Pay group, beside its page", async () => {
    renderAt(`/schedules/${recipherMonthly}?q=recipher`, data);

    const recipher = within(await list()).getByRole("listitem", {
      name: "Recipher Ltd",
    });
    expect(
      within(recipher).getByRole("link", { name: "Monthly salaried" }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      await within(
        screen.getByRole("region", { name: "Selected pay group" }),
      ).findByRole("heading", { name: "Recipher Ltd Monthly salaried" }),
    ).toBeVisible();
  });

  it("says to pick a Pay group when none is chosen", async () => {
    renderAt("/schedules", data);

    expect(await screen.findByText("Select a pay group")).toBeVisible();
  });

  it("searches by legal name, ignoring case", async () => {
    renderAt("/schedules?q=RECIPHER", data);

    expect((await shown()).map(({ legalName }) => legalName)).toEqual([
      "Recipher B.V.",
      "Recipher Ltd",
    ]);
    expect(
      within(await list()).getByRole("searchbox", {
        name: "Search legal entities",
      }),
    ).toHaveValue("RECIPHER");
  });

  it("says when nothing matches", async () => {
    renderAt("/schedules?q=nothing-like-it", data);

    expect(
      await within(await list()).findByText(/No legal entities match/),
    ).toHaveTextContent("No legal entities match nothing-like-it.");
  });

  it("pages the Legal Entities, keeping the query, and shows the last for a page past the end", async () => {
    renderAt("/schedules?q=acme&page=5&size=2", data);

    expect((await shown()).map(({ legalName }) => legalName)).toEqual([
      "Acme Construction (Scotland) Ltd",
    ]);
    expect(within(await list()).getByText("Page 2 of 2")).toBeVisible();
    expect(
      within(await list()).getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", "/schedules?q=acme&size=2");
  });

  it("links the next page, keeping the query", async () => {
    renderAt("/schedules?q=acme&size=2", data);

    expect((await shown()).map(({ legalName }) => legalName)).toEqual([
      "Acme Construction Ireland Ltd",
      "Acme Construction Ltd",
    ]);
    expect(
      within(await list()).getByRole("link", { name: "Next page" }),
    ).toHaveAttribute("href", "/schedules?q=acme&page=2&size=2");
  });

  it("lists Archived Pay groups after the open ones, marked, and Archived Legal Entities only with Show archived", async () => {
    const archived = await addLegalEntity("Zephyr Archived Ltd");
    const archivedOld = await data.addPayGroup(archived, {
      ...monthlyPayGroup,
      name: "Alpha monthly",
    });
    if (!archivedOld.ok) throw new Error(archivedOld.failure);
    await data.archivePayGroup(archived, archivedOld.value.id);
    await data.archiveLegalEntity(archived);
    const open = await addLegalEntity("Zephyr Open Ltd");
    const added = await data.addPayGroup(open, {
      ...monthlyPayGroup,
      name: "Alpha monthly",
    });
    if (!added.ok) throw new Error(added.failure);
    await data.archivePayGroup(open, added.value.id);
    renderAt("/schedules?q=zephyr", data);

    expect(await shown()).toEqual([
      {
        legalName: "Zephyr Open Ltd",
        payGroups: ["Monthly", "Alpha monthly (archived)"],
      },
    ]);

    fireEvent.click(
      within(await list()).getByRole("link", { name: "Show archived" }),
    );

    await waitFor(() =>
      expect(location()).toBe("/schedules?q=zephyr&archived"),
    );
    await waitFor(async () =>
      expect(await shown()).toEqual([
        {
          legalName: "Zephyr Archived Ltd",
          // Its open Pay group as it is: only its own Archive marks one.
          payGroups: ["Monthly", "Alpha monthly (archived)"],
        },
      ]),
    );
    expect(
      within(await list()).getByRole("link", { name: "Hide archived" }),
    ).toHaveAttribute("href", "/schedules?q=zephyr");
  });
});
