import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";
import { payDateMilestone } from "../lib/milestone-sets";
import { addMilestoneSet } from "../test/milestone-sets";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  funding,
  holdCountryYears,
} from "../test/schedules";

// The tests add Legal Entities and generate their Schedules, so they get
// their own database, each in a Country of its own with a small invented
// calendar.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** Today: Friday 11 December 2026, in Dec 2026. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/** The chosen Pay group's pane. */
const pane = () => screen.findByRole("region", { name: "Selected pay group" });

/** The Generate form, once it shows. */
async function form() {
  const heading = await within(await pane()).findByRole("heading", {
    name: "Generate schedules",
  });
  return within(heading.closest("form")!);
}

/** The select labelled `label`'s value as it shows it. */
async function shown(label: string) {
  return (await form()).getByLabelText(label).textContent;
}

/** Picks `option` from the select labelled `label`. */
async function choose(label: string, option: string) {
  const field = (await form()).getByLabelText(label);
  fireEvent.click(field);
  fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

/** Chooses the Cycle `name`, waiting for the form to open on its periods. */
async function chooseCycle(name: string, first: string) {
  await choose("Cycle", name);
  await waitFor(async () => expect(await shown("From")).toBe(first));
}

/** The options the select labelled `label` offers. */
async function options(label: string) {
  const field = (await form()).getByLabelText(label);
  fireEvent.click(field);
  fireEvent.keyDown(field, { key: "Enter" });
  const offered = (await screen.findAllByRole("option")).map(
    (option) => option.textContent,
  );
  fireEvent.keyDown(await screen.findByRole("listbox"), { key: "Escape" });
  return offered;
}

/** The Schedules timeline's rows, below its headings and months'. */
async function rows() {
  const grid = await within(await pane()).findByRole("table", {
    name: "Schedules",
  });
  return within(grid)
    .getAllByRole("row")
    .slice(1)
    .filter((row) => !row.hasAttribute("data-month"));
}

describe("/schedules/generate", () => {
  it("opens from the Pay group's page, in place of it, on that Pay group, keeping the list's query", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    renderAt(`/schedules/${payGroupId}?q=payroll`, data);

    fireEvent.click(
      await within(await pane()).findByRole("link", { name: "Generate" }),
    );

    await form();
    expect(location()).toBe(
      `/schedules/generate?payGroup=${payGroupId}&q=payroll`,
    );
    expect(
      within(await pane()).queryByRole("navigation", { name: "Pay group" }),
    ).not.toBeInTheDocument();
  });

  it("offers the periods from the one containing today to the last starting next year, all of them at first", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    renderAt(`/schedules/generate?payGroup=${payGroupId}`, data);

    const offered = [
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
    ];
    expect(await options("From")).toEqual(offered);
    expect(await options("To")).toEqual(offered);
    expect(await shown("From")).toBe("Dec 2026");
    expect(await shown("To")).toBe("Dec 2027");
  });

  it("says how many periods are chosen, and which Milestone set version they're built against", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    const set = await owner
      .selectFrom("payGroups")
      .innerJoin(
        "milestoneSets",
        "milestoneSets.id",
        "payGroups.milestoneSetId",
      )
      .select("milestoneSets.name")
      .where("payGroups.id", "=", payGroupId)
      .executeTakeFirstOrThrow();
    renderAt(`/schedules/generate?payGroup=${payGroupId}`, data);

    expect(
      await (
        await form()
      ).findByText(`13 pay periods, built against ${set.name}, version 1.`),
    ).toBeVisible();

    await choose("From", "Nov 2027");

    expect(
      await (
        await form()
      ).findByText(`2 pay periods, built against ${set.name}, version 1.`),
    ).toBeVisible();
  });

  it("has a button for each year, choosing the periods starting in it", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    renderAt(`/schedules/generate?payGroup=${payGroupId}`, data);

    const years = within(
      (await form()).getByRole("group", { name: "Whole year" }),
    ).getAllByRole("button");
    expect(years.map((year) => year.textContent)).toEqual(["2026", "2027"]);

    fireEvent.click(years[1]!);

    expect(await shown("From")).toBe("Jan 2027");
    expect(await shown("To")).toBe("Dec 2027");
    expect(await (await form()).findByText(/^12 pay periods/)).toBeVisible();

    fireEvent.click(years[0]!);

    expect(await shown("From")).toBe("Dec 2026");
    expect(await shown("To")).toBe("Dec 2026");
    expect(await (await form()).findByText(/^1 pay period,/)).toBeVisible();
  });

  it("generates the chosen periods' Drafts, landing on the Generation's result, whose grid shows their dates, striped amber", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "CZ");
    await holdCountryYears(owner, "CZ", {
      2026: { "Year’s end": "2026-12-31" },
      2027: {},
    });
    renderAt(`/schedules/generate?payGroup=${payGroupId}&q=payroll`, data);

    await choose("To", "Jan 2027");
    fireEvent.click((await form()).getByRole("button", { name: "Generate" }));

    const result = await within(await pane()).findByRole("region", {
      name: "Result",
    });
    expect(location()).toMatch(
      new RegExp(`^/schedules/${payGroupId}/generations/\\w{26}\\?q=payroll$`),
    );
    expect(
      within(result)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Dec 2026 · New · Draft", "Jan 2027 · New · Draft"]);

    fireEvent.click(within(result).getByRole("link", { name: "View" }));
    fireEvent.click(
      await screen.findByRole("switch", { name: "Periods without a schedule" }),
    );

    const [december, january, february] = await rows();
    expect(location()).toBe(`/schedules/${payGroupId}?q=payroll`);
    for (const row of [december, january]) {
      expect(row).toHaveAttribute("data-status", "draft");
      expect(within(row!).getAllByRole("cell")[0]).toHaveTextContent("Draft");
    }
    expect(
      within(december!)
        .getAllByRole("cell")
        .slice(2)
        .map((cell) => cell.textContent),
    ).toEqual([
      "Wed 30 Dec",
      "Regular",
      "Dec 2026New",
      "Funding Mon 28 Dec→Pay date Wed 30 Dec",
    ]);
    expect(
      within(january!)
        .getAllByRole("cell")
        .slice(2)
        .map((cell) => cell.textContent),
    ).toEqual([
      "Fri 29 Jan",
      "Regular",
      "Jan 2027New",
      "Funding Wed 27 Jan→Pay date Fri 29 Jan",
    ]);
    expect(february).toHaveAttribute("data-status", "none");
  });

  it("warns before generating of the Country-years the chosen range needs that aren't held", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "LT");
    await holdCountryYears(owner, "LT", { 2026: {} });
    renderAt(`/schedules/generate?payGroup=${payGroupId}`, data);

    const warning = await (
      await form()
    ).findByRole("note", { name: "Before generating" });
    expect(warning).toHaveTextContent(
      "12 of these pay periods will be skipped:Entities doesn’t hold the Holidays for LT 2027",
    );

    fireEvent.click(
      within(
        (await form()).getByRole("group", { name: "Whole year" }),
      ).getAllByRole("button")[0]!,
    );

    await vi.waitFor(async () =>
      expect(
        (await form()).queryByRole("note", { name: "Before generating" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("warns before generating of a missing Party", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "LV");
    await holdCountryYears(owner, "LV", { 2026: {}, 2027: {} });
    // Funding kept by the Account, which an Internal Legal Entity hasn't.
    const milestoneSetId = await addMilestoneSet(owner, {
      name: `Set ${payGroupId}`,
      frequency: "monthly",
      kind: "external",
      milestones: [
        { ...funding, account: true, payrollProvider: false },
        payDateMilestone,
      ],
    });
    await owner
      .updateTable("payGroups")
      .set({ milestoneSetId })
      .where("id", "=", payGroupId)
      .execute();
    renderAt(`/schedules/generate?payGroup=${payGroupId}`, data);

    expect(
      await (await form()).findByRole("note", { name: "Before generating" }),
    ).toHaveTextContent("13 of these pay periods will be skipped:No account");
  });

  it("warns before generating of Parties whose Working weeks share no day", async () => {
    const { payGroupId, payrollProviderId } = await addSchedulablePayGroup(
      owner,
      data,
      "FI",
    );
    await holdCountryYears(owner, "FI", { 2026: {}, 2027: {} });
    await holdCountryYears(owner, "SA", { 2026: {}, 2027: {} });
    // Funding kept by the Legal Entity in Finland, working Monday to
    // Friday, and the Payroll provider in Saudi Arabia, working weekends.
    await owner
      .updateTable("payrollProviders")
      .set({ country: "SA" })
      .where("id", "=", payrollProviderId)
      .execute();
    await owner
      .insertInto("workingWeeks")
      .values({
        id: newId(),
        country: "SA",
        days: [6, 7],
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .onConflict((conflict) =>
        conflict.column("country").doUpdateSet({ days: [6, 7] }),
      )
      .execute();
    const milestoneSetId = await addMilestoneSet(owner, {
      name: `Set ${payGroupId}`,
      frequency: "monthly",
      milestones: [{ ...funding, legalEntity: true }, payDateMilestone],
    });
    await owner
      .updateTable("payGroups")
      .set({ milestoneSetId })
      .where("id", "=", payGroupId)
      .execute();
    renderAt(`/schedules/generate?payGroup=${payGroupId}`, data);

    expect(
      await (await form()).findByRole("note", { name: "Before generating" }),
    ).toHaveTextContent(
      "13 of these pay periods will be skipped:No working day shared by legal entity and payroll provider",
    );
  });

  it("doesn't warn when every chosen period can be made", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "DK");
    await holdCountryYears(owner, "DK", { 2026: {}, 2027: {} });
    renderAt(`/schedules/generate?payGroup=${payGroupId}`, data);

    await form();
    expect(
      (await form()).queryByRole("note", { name: "Before generating" }),
    ).not.toBeInTheDocument();
  });

  it("goes back to the Pay group's page on Cancel", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    renderAt(`/schedules/generate?payGroup=${payGroupId}&q=payroll`, data);

    fireEvent.click((await form()).getByRole("link", { name: "Cancel" }));

    expect(
      await within(await pane()).findByRole("table", { name: "Schedules" }),
    ).toBeVisible();
    expect(location()).toBe(`/schedules/${payGroupId}?q=payroll`);
  });

  it("offers the Regular cycle and the Pay group's open Supplementary cycles, the Regular first", async () => {
    const added = await addSchedulablePayGroup(owner, data, "PL");
    await addSupplementaryCycle(owner, data, added, {
      name: "Quarterly bonus",
    });
    const { cycleId } = await addSupplementaryCycle(owner, data, added, {
      name: "Annual bonus",
      frequency: "annually",
    });
    await owner
      .updateTable("supplementaryCycles")
      .set({ archived: true })
      .where("id", "=", cycleId)
      .execute();
    renderAt(`/schedules/generate?payGroup=${added.payGroupId}`, data);

    expect(await shown("Cycle")).toBe("Regular");
    expect(await options("Cycle")).toEqual(["Regular", "Quarterly bonus"]);
  });

  it("offers a Supplementary cycle's own periods, once it's chosen", async () => {
    const added = await addSchedulablePayGroup(owner, data, "PL");
    await addSupplementaryCycle(owner, data, added, {
      name: "Quarterly bonus",
    });
    renderAt(
      `/schedules/generate?payGroup=${added.payGroupId}&q=payroll`,
      data,
    );

    await chooseCycle("Quarterly bonus", "Oct – Dec 2026");

    expect(await options("From")).toEqual([
      "Oct – Dec 2026",
      "Jan – Mar 2027",
      "Apr – Jun 2027",
      "Jul – Sep 2027",
      "Oct – Dec 2027",
    ]);
    expect(await shown("Cycle")).toBe("Quarterly bonus");
    expect(location()).toMatch(
      new RegExp(
        `^/schedules/generate\\?payGroup=${added.payGroupId}&q=payroll&cycle=\\w{26}$`,
      ),
    );
  });

  it("generates the chosen Supplementary cycle's Drafts, landing on its Generation, headed by the cycle", async () => {
    const added = await addSchedulablePayGroup(owner, data, "SK");
    await holdCountryYears(owner, "SK", { 2026: {}, 2027: {} });
    await addSupplementaryCycle(owner, data, added, {
      name: "Quarterly bonus",
    });
    renderAt(`/schedules/generate?payGroup=${added.payGroupId}`, data);

    await chooseCycle("Quarterly bonus", "Oct – Dec 2026");
    await choose("To", "Jan – Mar 2027");
    fireEvent.click((await form()).getByRole("button", { name: "Generate" }));

    const result = await within(await pane()).findByRole("region", {
      name: "Result",
    });
    expect(
      within(result)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Oct – Dec 2026 · New · Draft", "Jan – Mar 2027 · New · Draft"]);
    const [generation] = within(
      await within(await pane()).findByRole("list", { name: "Generations" }),
    ).getAllByRole("link", { expanded: true });
    expect(generation).toHaveTextContent(
      /^Quarterly bonusOct – Dec 2026 – Jan – Mar 2027/,
    );
  });

  it("warns before generating of what a Supplementary cycle's periods need", async () => {
    const added = await addSchedulablePayGroup(owner, data, "LT");
    await holdCountryYears(owner, "LT", { 2026: {} });
    const { cycleId } = await addSupplementaryCycle(owner, data, added);
    renderAt(
      `/schedules/generate?payGroup=${added.payGroupId}&cycle=${cycleId}`,
      data,
    );

    const note = (await form()).getByRole("note", {
      name: "Before generating",
    });
    expect(note).toHaveTextContent(
      "4 of these pay periods will be skipped:Entities doesn’t hold the Holidays for LT 2027",
    );
  });

  it.each([
    ["no", async () => ""],
    ["an unknown", async () => "01KJ4M8Z2B3W5Q6R7T8V9PG999"],
    ["a malformed", async () => "not-a-pay-group"],
    [
      "an Archived",
      async () => {
        const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
        await owner
          .updateTable("payGroups")
          .set({ archived: true })
          .where("id", "=", payGroupId)
          .execute();
        return payGroupId;
      },
    ],
    [
      "an Archived Legal Entity's",
      async () => {
        const { legalEntityId, payGroupId } = await addSchedulablePayGroup(
          owner,
          data,
          "PL",
        );
        await owner
          .updateTable("legalEntities")
          .set({ archived: true })
          .where("id", "=", legalEntityId)
          .execute();
        return payGroupId;
      },
    ],
  ])(
    "opens with nothing chosen for %s Pay group, only the two selects, Generate disabled",
    async (_, payGroup) => {
      const id = await payGroup();
      renderAt(`/schedules/generate${id ? `?payGroup=${id}` : ""}`, data);

      expect(await shown("Legal entity")).toBe("Choose a legal entity");
      expect(await shown("Pay group")).toBe("Choose a pay group");
      const shows = await form();
      for (const label of ["Cycle", "From", "To"]) {
        expect(shows.queryByLabelText(label)).not.toBeInTheDocument();
      }
      expect(
        shows.queryByRole("group", { name: "Whole year" }),
      ).not.toBeInTheDocument();
      expect(shows.queryByText(/pay periods?/)).not.toBeInTheDocument();
      expect(shows.getByRole("button", { name: "Generate" })).toBeDisabled();
    },
  );
});
