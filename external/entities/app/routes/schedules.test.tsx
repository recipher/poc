import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { monthlyPayGroup } from "../test/pay-groups";
import { recipherPayroll } from "../test/payroll-providers";
import {
  chips,
  fieldsOf,
  linksIn,
  payGroupsListed,
  rowsIn,
  toggleArchived,
} from "../test/list";
import { location, renderAt } from "../test/render";
import { addSchedulablePayGroup, holdCountryYears } from "../test/schedules";
import { ukPayrollTeam } from "../test/operations-teams.ts";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

const recipherMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG001";

const list = () => screen.findByRole("region", { name: "Schedules" });

const shown = async () =>
  (await payGroupsListed()).map(([legalName, ...payGroups]) => ({
    legalName,
    payGroups,
  }));

async function rowsOf(legalName: string) {
  await rowsIn("Schedules");
  return within(within(await list()).getByRole("list", { name: legalName }));
}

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
    const ireland = await rowsOf("Acme Construction Ireland Ltd");
    expect(await ireland.findByRole("img", { name: "Ireland" })).toBeVisible();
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
        [live, /^Live to 31 Jan 2027/],
        [none, /^No Live Schedules/],
      ] as const) {
        const { legalName } = (await data.findLegalEntity(legalEntityId))!;
        expect((await rowsOf(legalName)).getByText(says)).toBeVisible();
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

    const recipher = await rowsOf("Recipher Ltd");
    expect(
      recipher.getByRole("link", { name: /Monthly salaried/ }),
    ).toHaveAttribute("href", `/schedules/${recipherMonthly}?q=recipher`);
  });

  it("marks the chosen Pay group, beside its page", async () => {
    renderAt(`/schedules/${recipherMonthly}?q=recipher`, data);

    const recipher = await rowsOf("Recipher Ltd");
    expect(
      recipher.getByRole("link", { name: /Monthly salaried/ }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      await within(
        screen.getByRole("region", { name: "Selected Pay group" }),
      ).findByRole("heading", { name: "Recipher Ltd Monthly salaried" }),
    ).toBeVisible();
  });

  it("says to choose a Pay group when none is chosen", async () => {
    renderAt("/schedules", data);

    expect(await screen.findByText("Choose a Pay group")).toBeVisible();
  });

  it("searches by legal name, ignoring case", async () => {
    renderAt("/schedules?q=RECIPHER", data);

    expect((await shown()).map(({ legalName }) => legalName)).toEqual([
      "Recipher B.V.",
      "Recipher Ltd",
    ]);
    expect(
      within(await list()).getByRole("searchbox", {
        name: "Search Pay groups",
      }),
    ).toHaveValue("RECIPHER");
  });

  it("says when nothing matches", async () => {
    renderAt("/schedules?q=nothing-like-it", data);

    expect(
      await within(await list()).findByText("No Pay groups match"),
    ).toBeVisible();
    expect(
      within(await list()).getByText("You searched for “nothing-like-it”."),
    ).toBeVisible();
  });

  it("pages the Pay groups, keeping the query, and shows the last for a page past the end", async () => {
    renderAt("/schedules?q=acme&page=9&size=3", data);

    expect(await shown()).toEqual([
      {
        legalName: "Acme Construction (Scotland) Ltd",
        payGroups: ["Monthly"],
      },
    ]);
    expect(within(await list()).getByText("4 to 4 of 4")).toBeVisible();
    expect(
      within(await list()).getByRole("link", { name: "Previous page" }),
    ).toHaveAttribute("href", "/schedules?q=acme&size=3");
  });

  it("links the next page, keeping the query, and carries a Legal Entity's Pay groups on to it", async () => {
    renderAt("/schedules?q=acme&size=2", data);

    expect(await shown()).toEqual([
      { legalName: "Acme Construction Ireland Ltd", payGroups: ["Weekly"] },
      {
        legalName: "Acme Construction Ltd",
        payGroups: ["Fortnightly site staff"],
      },
    ]);
    fireEvent.click(
      within(await list()).getByRole("link", { name: "Next page" }),
    );

    await waitFor(() =>
      expect(location()).toBe("/schedules?q=acme&page=2&size=2"),
    );
    await waitFor(async () =>
      expect(await shown()).toEqual([
        { legalName: "Acme Construction Ltd", payGroups: ["Monthly"] },
        {
          legalName: "Acme Construction (Scotland) Ltd",
          payGroups: ["Monthly"],
        },
      ]),
    );
  });

  it("leaves Archived Pay groups and those of Archived Legal Entities out, and Show Archived lists only them", async () => {
    const closed = await addLegalEntity("Zephyr Archived Ltd");
    const closedOld = await data.addPayGroup(closed, {
      ...monthlyPayGroup,
      name: "Alpha monthly",
    });
    if (!closedOld.ok) throw new Error(closedOld.failure);
    await data.archivePayGroup(closed, closedOld.value.id);
    await data.archiveLegalEntity(closed);
    const open = await addLegalEntity("Zephyr Open Ltd");
    const added = await data.addPayGroup(open, {
      ...monthlyPayGroup,
      name: "Alpha monthly",
    });
    if (!added.ok) throw new Error(added.failure);
    await data.archivePayGroup(open, added.value.id);
    renderAt("/schedules?q=zephyr", data);

    expect(await shown()).toEqual([
      { legalName: "Zephyr Open Ltd", payGroups: ["Monthly"] },
    ]);

    await toggleArchived();

    await waitFor(() =>
      expect(location()).toBe("/schedules?q=zephyr&archived"),
    );
    await waitFor(async () =>
      expect(await shown()).toEqual([
        {
          legalName: "Zephyr Archived Ltd",
          payGroups: ["Monthly", "Alpha monthly"],
        },
        { legalName: "Zephyr Open Ltd", payGroups: ["Alpha monthly"] },
      ]),
    );
    expect(chips()).toEqual(["Archived"]);
    // Which of an Archived Legal Entity's are Archived themselves.
    expect(
      (await rowsIn("Schedules")).map((row) => fieldsOf(row).at(-1)),
    ).toEqual(["No Live Schedules", "Archived", "Archived"]);
  });

  it("keeps the calendar's options through a search, without the Cycles hidden", async () => {
    renderAt(`/schedules/${recipherMonthly}?view=year&hide=regular`, data);

    fireEvent.change(
      within(await list()).getByRole("searchbox", {
        name: "Search Pay groups",
      }),
      { target: { value: "acme" } },
    );

    await waitFor(() => expect(location()).toContain("q=acme"));
    expect(location()).toContain("view=year");
    await waitFor(async () =>
      expect((await linksIn("Schedules"))[0]).toHaveAttribute(
        "href",
        expect.stringMatching(/\?q=acme&view=year$/),
      ),
    );
  });
});
