import { newId } from "@poc/db";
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
import { monthlyPayGroup } from "../test/pay-groups";
import {
  addAccountPayGroup,
  addSchedulablePayGroup,
  addSupplementaryCycle,
  funding,
  holdCountryYears,
} from "../test/schedules";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/** Entities' data as a User of its own, with no Bulk generation running. */
function asUser() {
  const id = newId();
  return createEntitiesData(
    db,
    { id: `auth0|${id}`, name: "Bob", email: "bob@example.com" },
    memoryPublisher<LegalEntityEvent>(),
  );
}

async function legalNameOf(id: string) {
  const { legalName } = await owner
    .selectFrom("legalEntities")
    .select("legalName")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  return legalName;
}

async function addPayGroup(
  legalEntityId: string,
  name: string,
  milestoneSetId: string | null,
) {
  const added = await data.addPayGroup(legalEntityId, {
    ...monthlyPayGroup,
    name,
    milestoneSetId,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

async function archivePayGroup(id: string) {
  await owner
    .updateTable("payGroups")
    .set({ archived: true })
    .where("id", "=", id)
    .execute();
}

const pane = () => screen.findByRole("region", { name: "Selected Pay group" });

async function form() {
  const heading = await within(await pane()).findByRole("heading", {
    name: "Generate Schedules",
  });
  return within(heading.closest("form")!);
}

async function shown(label: string) {
  return (await form()).getByLabelText(label).textContent;
}

async function choose(label: string, option: string) {
  const field = (await form()).getByLabelText(label);
  fireEvent.click(field);
  fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

async function chooseCycle(name: string, first: string) {
  await choose("Cycle", name);
  await waitFor(async () => expect(await shown("From")).toBe(first));
}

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
  it("opens from the App header on a Pay group's page, in place of it, on that Pay group, keeping the list's query", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    renderAt(`/schedules/${payGroupId}?q=payroll`, data);

    await within(await pane()).findByRole("navigation", { name: "Pay group" });
    const generate = screen.getByRole("link", { name: "Generate Schedules" });
    expect(generate).toHaveAttribute(
      "href",
      `/schedules/generate?payGroup=${payGroupId}&q=payroll`,
    );
    fireEvent.click(generate);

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
      ).findByText(`13 Pay periods, built against ${set.name}, version 1.`),
    ).toBeVisible();

    await choose("From", "Nov 2027");

    expect(
      await (
        await form()
      ).findByText(`2 Pay periods, built against ${set.name}, version 1.`),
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
    expect(await (await form()).findByText(/^12 Pay periods/)).toBeVisible();

    fireEvent.click(years[0]!);

    expect(await shown("From")).toBe("Dec 2026");
    expect(await shown("To")).toBe("Dec 2026");
    expect(await (await form()).findByText(/^1 Pay period,/)).toBeVisible();
  });

  it("generates the chosen periods' Drafts, landing on the Generation's result, whose grid shows their dates, each marked Draft", async () => {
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
      await screen.findByRole("switch", { name: "Periods without a Schedule" }),
    );

    const [december, january, february] = await rows();
    expect(location()).toBe(`/schedules/${payGroupId}?q=payroll&unscheduled`);
    for (const row of [december, january]) {
      expect(row).toHaveAttribute("data-status", "draft");
      expect(within(row!).getByText("Draft · New")).toBeVisible();
    }
    expect(
      within(december!)
        .getAllByRole("cell")
        .slice(1)
        .map((cell) => cell.textContent),
    ).toEqual([
      "Wed 30 Dec",
      "Regular",
      "Dec 2026Draft · New",
      "Funding Mon 28 DecPay date Wed 30 Dec",
    ]);
    expect(
      within(january!)
        .getAllByRole("cell")
        .slice(1)
        .map((cell) => cell.textContent),
    ).toEqual([
      "Fri 29 Jan",
      "Regular",
      "Jan 2027Draft · New",
      "Funding Wed 27 JanPay date Fri 29 Jan",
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
      "12 of these Pay periods will be skipped:Entities doesn’t hold the Holidays for LT 2027",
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
    ).toHaveTextContent("13 of these Pay periods will be skipped:No Account");
  });

  it("warns before generating of Parties whose Working weeks share no day", async () => {
    const { payGroupId, payrollProviderId } = await addSchedulablePayGroup(
      owner,
      data,
      "FI",
    );
    await holdCountryYears(owner, "FI", { 2026: {}, 2027: {} });
    await holdCountryYears(owner, "SA", { 2026: {}, 2027: {} });
    await owner
      .updateTable("payrollProviders")
      .set({ country: "SA" })
      .where("id", "=", payrollProviderId)
      .execute();
    await owner
      .updateTable("workingWeekCopies")
      .set({ days: [6, 7] })
      .where("country", "=", "SA")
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
      "13 of these Pay periods will be skipped:No Working day shared by Legal Entity and Payroll provider",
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

  it("offers the Regular cycle and the Pay group's open Supplementary cycles, the Regular first, then all of them", async () => {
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
    expect(await options("Cycle")).toEqual([
      "Regular",
      "Quarterly bonus",
      "All Cycles",
    ]);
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

  it("generates the chosen Supplementary cycle's Drafts, landing on its Generation, headed by the Cycle", async () => {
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
      "4 of these Pay periods will be skipped:Entities doesn’t hold the Holidays for LT 2027",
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

      expect(await shown("Legal Entity")).toBe("Choose a Legal Entity");
      expect(await shown("Pay group")).toBe("Choose a Pay group");
      const shows = await form();
      for (const label of ["Cycle", "From", "To"]) {
        expect(shows.queryByLabelText(label)).not.toBeInTheDocument();
      }
      expect(
        shows.queryByRole("group", { name: "Whole year" }),
      ).not.toBeInTheDocument();
      expect(shows.queryByText(/Pay periods?/)).not.toBeInTheDocument();
      expect(shows.getByRole("button", { name: "Generate" })).toBeDisabled();
    },
  );

  it("highlights no Pay group in the list while it's open", async () => {
    const { legalEntityId, payGroupId } = await addSchedulablePayGroup(
      owner,
      data,
      "PL",
    );
    const legalName = await legalNameOf(legalEntityId);
    renderAt(`/schedules/generate?payGroup=${payGroupId}&q=${legalName}`, data);

    await form();
    const listed = within(
      screen.getByRole("region", { name: "Schedules" }),
    ).getByRole("list", { name: legalName });
    expect(
      within(listed).getByRole("link", { name: /Monthly/ }),
    ).not.toHaveAttribute("aria-current");
  });

  it("preselects the Legal Entity and Pay group `payGroup` names", async () => {
    const { legalEntityId, payGroupId } = await addSchedulablePayGroup(
      owner,
      data,
      "PL",
    );
    renderAt(`/schedules/generate?payGroup=${payGroupId}`, data);

    expect(await shown("Legal Entity")).toBe(await legalNameOf(legalEntityId));
    expect(await shown("Pay group")).toBe("Monthly");
  });

  it("posts no Legal Entity, the Pay group naming its own", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    renderAt(`/schedules/generate?payGroup=${payGroupId}`, data);

    const field = (await form()).getByLabelText("Legal Entity");
    expect([...new FormData(field.closest("form")!).keys()]).not.toContain(
      "legalEntity",
    );
  });

  it("offers the open Legal Entities, Internal and Accounts', that have an open Pay group", async () => {
    const internal = await addSchedulablePayGroup(owner, data, "PL");
    const account = await addAccountPayGroup(owner, data, "PL");
    const archived = await addSchedulablePayGroup(owner, data, "PL");
    await owner
      .updateTable("legalEntities")
      .set({ archived: true })
      .where("id", "=", archived.legalEntityId)
      .execute();
    const noOpenPayGroup = await addSchedulablePayGroup(owner, data, "PL");
    await archivePayGroup(noOpenPayGroup.payGroupId);
    renderAt("/schedules/generate", data);

    await form();
    const offered = await options("Legal Entity");
    expect(offered).toContain(await legalNameOf(internal.legalEntityId));
    expect(offered).toContain(await legalNameOf(account.legalEntityId));
    expect(offered).not.toContain(await legalNameOf(archived.legalEntityId));
    expect(offered).not.toContain(
      await legalNameOf(noOpenPayGroup.legalEntityId),
    );
  });

  it("offers only the chosen Legal Entity's open Pay groups, choosing none of them", async () => {
    const { legalEntityId, milestoneSetId } = await addSchedulablePayGroup(
      owner,
      data,
      "PL",
    );
    await addPayGroup(legalEntityId, "Weekly staff", milestoneSetId);
    await archivePayGroup(
      await addPayGroup(legalEntityId, "Old staff", milestoneSetId),
    );
    renderAt("/schedules/generate?q=payroll", data);

    await choose("Legal Entity", await legalNameOf(legalEntityId));

    expect(await shown("Pay group")).toBe("Choose a Pay group");
    expect(await options("Pay group")).toEqual([
      "Monthly",
      "Weekly staff",
      "All Pay groups",
    ]);
    expect(location()).toBe("/schedules/generate?q=payroll");
    expect(
      (await form()).getByRole("button", { name: "Generate" }),
    ).toBeDisabled();
  });

  it("chooses the Legal Entity's only open Pay group for it", async () => {
    const { legalEntityId, payGroupId, milestoneSetId } =
      await addSchedulablePayGroup(owner, data, "PL");
    await archivePayGroup(
      await addPayGroup(legalEntityId, "Old staff", milestoneSetId),
    );
    renderAt("/schedules/generate?q=payroll", data);

    await choose("Legal Entity", await legalNameOf(legalEntityId));

    await waitFor(async () => expect(await shown("From")).toBe("Dec 2026"));
    expect(await shown("Pay group")).toBe("Monthly");
    expect(location()).toBe(
      `/schedules/generate?q=payroll&payGroup=${payGroupId}`,
    );
  });

  it("clears the Pay group, and its Cycle and range, when the Legal Entity changes", async () => {
    const first = await addSchedulablePayGroup(owner, data, "PL");
    const { cycleId } = await addSupplementaryCycle(owner, data, first);
    const other = await addSchedulablePayGroup(owner, data, "PL");
    await addPayGroup(
      other.legalEntityId,
      "Weekly staff",
      other.milestoneSetId,
    );
    renderAt(
      `/schedules/generate?payGroup=${first.payGroupId}&q=payroll&cycle=${cycleId}&from=2027-01-01&to=2027-03-01`,
      data,
    );

    await form();
    await choose("Legal Entity", await legalNameOf(other.legalEntityId));

    await waitFor(() =>
      expect(location()).toBe("/schedules/generate?q=payroll"),
    );
    expect(await shown("Legal Entity")).toBe(
      await legalNameOf(other.legalEntityId),
    );
    expect(await shown("Pay group")).toBe("Choose a Pay group");
    const shows = await form();
    for (const label of ["Cycle", "From", "To"]) {
      expect(shows.queryByLabelText(label)).not.toBeInTheDocument();
    }
    expect(shows.getByRole("button", { name: "Generate" })).toBeDisabled();
  });

  it("opens the form afresh on the Pay group chosen, dropping the Cycle and range", async () => {
    const first = await addSchedulablePayGroup(owner, data, "PL");
    const { cycleId } = await addSupplementaryCycle(owner, data, first);
    const weekly = await addPayGroup(
      first.legalEntityId,
      "Weekly staff",
      first.milestoneSetId,
    );
    renderAt(
      `/schedules/generate?payGroup=${first.payGroupId}&q=payroll&cycle=${cycleId}&from=2027-01-01&to=2027-01-01`,
      data,
    );
    await waitFor(async () => expect(await shown("To")).toBe("Jan – Mar 2027"));

    await choose("Pay group", "Weekly staff");

    await waitFor(() =>
      expect(location()).toBe(
        `/schedules/generate?payGroup=${weekly}&q=payroll`,
      ),
    );
    await waitFor(async () => expect(await shown("To")).toBe("Dec 2027"));
    expect(await shown("From")).toBe("Dec 2026");
    expect(await shown("Pay group")).toBe("Weekly staff");
    expect(await shown("Cycle")).toBe("Regular");
  });

  it("offers All Cycles of a Pay group with only its Regular cycle, over every month, saying how much that covers", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    renderAt(
      `/schedules/generate?payGroup=${payGroupId}&q=payroll&from=2027-01-01&to=2027-01-01`,
      data,
    );
    expect(await shown("Cycle")).toBe("Regular");

    await choose("Cycle", "All Cycles");

    await waitFor(() =>
      expect(location()).toBe(
        `/schedules/generate?payGroup=${payGroupId}&q=payroll&cycle=all`,
      ),
    );
    await waitFor(async () => expect(await shown("Cycle")).toBe("All Cycles"));
    const shows = await form();
    for (const label of ["From", "To"]) {
      expect(shows.queryByLabelText(label)).not.toBeInTheDocument();
    }
    expect(await shown("From month")).toBe("Dec 2026");
    expect(await shown("To month")).toBe("Dec 2027");
    expect(shows.getByText(/^1 Cycle in 1 Pay group/)).toBeVisible();
    expect(shows.getByRole("button", { name: "Generate" })).toBeEnabled();
  });

  it("offers All Pay groups of a Legal Entity, and says how much each choice of months covers", async () => {
    const added = await addSchedulablePayGroup(owner, data, "PL");
    await addSupplementaryCycle(owner, data, added);
    await addPayGroup(added.legalEntityId, "Directors", null);
    renderAt("/schedules/generate?q=payroll", data);

    await form();
    await choose("Legal Entity", await legalNameOf(added.legalEntityId));
    await waitFor(async () =>
      expect(await options("Pay group")).toEqual([
        "Directors",
        "Monthly",
        "All Pay groups",
      ]),
    );
    const generate = async () =>
      (await form()).getByRole("button", { name: "Generate" });
    expect(await generate()).toBeDisabled();

    await choose("Pay group", "All Pay groups");

    await waitFor(() =>
      expect(location()).toBe(
        `/schedules/generate?q=payroll&legalEntity=${added.legalEntityId}&payGroup=all`,
      ),
    );
    expect(
      await (await form()).findByText(/^3 Cycles in 2 Pay groups/),
    ).toBeVisible();
    expect(await shown("Pay group")).toBe("All Pay groups");
    expect((await form()).queryByLabelText("Cycle")).not.toBeInTheDocument();
    const months = await options("From month");
    expect(months).toHaveLength(13);
    expect(months[0]).toBe("Dec 2026");
    expect(await generate()).toBeEnabled();

    // The quarterly bonus has no Pay period starting in February or March.
    await choose("From month", "Feb 2027");
    await choose("To month", "Mar 2027");

    expect(
      await (await form()).findByText(/^2 Cycles in 2 Pay groups/),
    ).toBeVisible();
    expect(await generate()).toBeEnabled();

    await choose("To month", "Jan 2027");

    expect(
      await (await form()).findByText(/^0 Cycles in 0 Pay groups/),
    ).toBeVisible();
    expect(await generate()).toBeDisabled();
  });

  it("starts a Bulk generation for a Legal Entity's Pay groups over the months chosen, landing on its page", async () => {
    const data = asUser();
    const { legalEntityId } = await addSchedulablePayGroup(owner, data, "EE");
    const legalName = await legalNameOf(legalEntityId);
    renderAt(
      `/schedules/generate?legalEntity=${legalEntityId}&payGroup=all&from=2027-01-01&to=2027-03-01`,
      data,
    );
    expect(await shown("From month")).toBe("Jan 2027");

    fireEvent.click((await form()).getByRole("button", { name: "Generate" }));

    const page = await within(await pane()).findByRole("article", {
      name: "Bulk generation",
    });
    expect(page).toHaveTextContent(`Every Pay group of ${legalName}`);
    expect(page).toHaveTextContent("Jan 2027 – Mar 2027");
    expect(
      await screen.findByText(`Started generating Schedules for ${legalName}`),
    ).toBeInTheDocument();
  });

  it("starts a Bulk generation for All Legal Entities, once that's chosen", async () => {
    const data = asUser();
    const { legalEntityId } = await addSchedulablePayGroup(owner, data, "EE");
    await addPayGroup(legalEntityId, "Directors", null);
    renderAt("/schedules/generate?q=payroll", data);
    expect(
      (await form()).getByRole("button", { name: "Generate" }),
    ).toBeDisabled();

    await choose("Legal Entity", "All Legal Entities");

    await waitFor(() =>
      expect(location()).toBe("/schedules/generate?q=payroll&legalEntity=all"),
    );
    const size = await (
      await form()
    ).findByText(/^\d+ Cycles in \d+ Pay groups/);
    const cycles = /^\d+/.exec(size.textContent)![0];
    expect(await shown("Legal Entity")).toBe("All Legal Entities");
    expect(await shown("Pay group")).toBe("All Pay groups");
    expect((await form()).getByLabelText("Pay group")).toBeDisabled();

    fireEvent.click((await form()).getByRole("button", { name: "Generate" }));

    const page = await within(await pane()).findByRole("article", {
      name: "Bulk generation",
    });
    expect(page).toHaveTextContent("Every Legal Entity");
    expect(page).toHaveTextContent(`0 of ${cycles} Cycles`);
    expect(
      await screen.findByText(
        "Started generating Schedules for all Legal Entities",
      ),
    ).toBeInTheDocument();
  });

  it("goes back to choosing a Pay group when one Legal Entity is chosen in place of all", async () => {
    const { legalEntityId } = await addSchedulablePayGroup(owner, data, "PL");
    await addPayGroup(legalEntityId, "Directors", null);
    renderAt("/schedules/generate?q=payroll&legalEntity=all", data);
    await (await form()).findByLabelText("From month");

    await choose("Legal Entity", await legalNameOf(legalEntityId));

    await waitFor(() =>
      expect(location()).toBe("/schedules/generate?q=payroll"),
    );
    expect(await shown("Pay group")).toBe("Choose a Pay group");
    expect(
      (await form()).getByRole("button", { name: "Generate" }),
    ).toBeDisabled();
  });

  it("leaves for the Schedules list when the Legal Entity is Archived before All Pay groups starts", async () => {
    const data = asUser();
    const { legalEntityId } = await addSchedulablePayGroup(owner, data, "EE");
    const legalName = await legalNameOf(legalEntityId);
    renderAt(
      `/schedules/generate?q=payroll&legalEntity=${legalEntityId}&payGroup=all`,
      data,
    );
    const generate = (await form()).getByRole("button", { name: "Generate" });
    await owner
      .updateTable("legalEntities")
      .set({ archived: true })
      .where("id", "=", legalEntityId)
      .execute();

    fireEvent.click(generate);

    await waitFor(() => expect(location()).toBe("/schedules?q=payroll"));
    expect(
      await screen.findByText(
        `Couldn’t start generating Schedules for ${legalName}: it was Archived by someone else`,
      ),
    ).toBeInTheDocument();
  });

  it("says so when nothing is left to cover by the time it starts", async () => {
    const data = asUser();
    const { legalEntityId, payGroupId } = await addSchedulablePayGroup(
      owner,
      data,
      "EE",
    );
    renderAt(
      `/schedules/generate?legalEntity=${legalEntityId}&payGroup=all`,
      data,
    );
    const generate = (await form()).getByRole("button", { name: "Generate" });
    await archivePayGroup(payGroupId);

    fireEvent.click(generate);

    expect(await (await form()).findByRole("alert")).toHaveTextContent(
      "No Cycle has a Pay period to generate in these months any more",
    );
  });

  it("starts a Bulk generation for All Cycles, landing on its page", async () => {
    const data = asUser();
    const added = await addSchedulablePayGroup(owner, data, "EE");
    await addSupplementaryCycle(owner, data, added);
    renderAt(
      `/schedules/generate?payGroup=${added.payGroupId}&q=payroll&cycle=all`,
      data,
    );

    fireEvent.click((await form()).getByRole("button", { name: "Generate" }));

    const page = await within(await pane()).findByRole("article", {
      name: "Bulk generation",
    });
    expect(page).toHaveTextContent("0 of 2 Cycles");
    expect(location()).toMatch(
      /^\/schedules\/bulk-generations\/\w{26}\?q=payroll$/,
    );
    expect(
      await screen.findByText("Started generating Schedules for Monthly"),
    ).toBeInTheDocument();
  });

  it("refuses All Cycles while the User has a Bulk generation running, with a link to it", async () => {
    const data = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "EE");
    const running = await data.startBulkGeneration(
      {
        kind: "pay-group",
        payGroupId,
      },
      "all",
    );
    if (!running.ok) throw new Error(running.failure);
    renderAt(
      `/schedules/generate?payGroup=${payGroupId}&q=payroll&cycle=all`,
      data,
    );

    fireEvent.click((await form()).getByRole("button", { name: "Generate" }));

    const alert = await (await form()).findByRole("alert");
    expect(alert).toHaveTextContent("You have a Bulk generation running");
    expect(within(alert).getByRole("link")).toHaveAttribute(
      "href",
      `/schedules/bulk-generations/${running.value.id}?q=payroll`,
    );
  });

  it("leaves for the Pay group's page when it's Archived before All Cycles starts", async () => {
    const data = asUser();
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "EE");
    renderAt(`/schedules/generate?payGroup=${payGroupId}&cycle=all`, data);
    const generate = (await form()).getByRole("button", { name: "Generate" });
    await archivePayGroup(payGroupId);

    fireEvent.click(generate);

    await waitFor(() => expect(location()).toBe(`/schedules/${payGroupId}`));
    expect(
      await screen.findByText(
        "Couldn’t start generating Schedules for Monthly: it was Archived by someone else",
      ),
    ).toBeInTheDocument();
  });

  it("generates for the Pay group chosen in the form, landing on its Generation's result", async () => {
    const first = await addSchedulablePayGroup(owner, data, "EE");
    await holdCountryYears(owner, "EE", { 2026: {}, 2027: {} });
    const other = await addSchedulablePayGroup(owner, data, "EE");
    renderAt(
      `/schedules/generate?payGroup=${first.payGroupId}&q=payroll`,
      data,
    );

    await form();
    await choose("Legal Entity", await legalNameOf(other.legalEntityId));
    await waitFor(async () => expect(await shown("From")).toBe("Dec 2026"));
    await choose("To", "Dec 2026");
    fireEvent.click((await form()).getByRole("button", { name: "Generate" }));

    await within(await pane()).findByRole("region", { name: "Result" });
    expect(location()).toMatch(
      new RegExp(
        `^/schedules/${other.payGroupId}/generations/\\w{26}\\?q=payroll$`,
      ),
    );
  });

  it("goes back to the Pay group's page it opened on, on Cancel, though another is chosen", async () => {
    const first = await addSchedulablePayGroup(owner, data, "PL");
    const other = await addSchedulablePayGroup(owner, data, "PL");
    renderAt(
      `/schedules/generate?payGroup=${first.payGroupId}&q=payroll`,
      data,
    );

    await form();
    await choose("Legal Entity", await legalNameOf(other.legalEntityId));
    await waitFor(async () => expect(await shown("From")).toBe("Dec 2026"));
    fireEvent.click((await form()).getByRole("link", { name: "Cancel" }));

    await waitFor(() =>
      expect(location()).toBe(`/schedules/${first.payGroupId}?q=payroll`),
    );
  });

  it("starts afresh, with nothing chosen, from the App header's Generate Schedules while it's open, its Cancel going to the Schedules list", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "PL");
    renderAt(`/schedules/generate?payGroup=${payGroupId}&q=payroll`, data);
    await waitFor(async () => expect(await shown("From")).toBe("Dec 2026"));

    fireEvent.click(screen.getByRole("link", { name: "Generate Schedules" }));

    await waitFor(() =>
      expect(location()).toBe("/schedules/generate?q=payroll"),
    );
    expect(await shown("Legal Entity")).toBe("Choose a Legal Entity");
    expect(await shown("Pay group")).toBe("Choose a Pay group");
    expect((await form()).queryByLabelText("From")).not.toBeInTheDocument();
    fireEvent.click((await form()).getByRole("link", { name: "Cancel" }));

    await waitFor(() => expect(location()).toBe("/schedules?q=payroll"));
  });

  it("goes back to the Schedules list on Cancel, opened on no Pay group", async () => {
    renderAt("/schedules/generate?q=payroll", data);

    fireEvent.click((await form()).getByRole("link", { name: "Cancel" }));

    await waitFor(() => expect(location()).toBe("/schedules?q=payroll"));
  });

  it("offers a Pay group with no Milestone set, saying so, and refuses to generate it", async () => {
    const { legalEntityId } = await addSchedulablePayGroup(owner, data, "PL");
    const unset = await addPayGroup(legalEntityId, "Unset staff", null);
    const defaults = await owner
      .updateTable("milestoneSets")
      .set({ isDefault: false })
      .where("isDefault", "=", true)
      .where("frequency", "=", "monthly")
      .where("kind", "=", "internal")
      .returning("id")
      .execute();
    try {
      renderAt(`/schedules/generate?payGroup=${unset}`, data);

      expect(
        await (
          await form()
        ).findByText(
          "13 Pay periods, with no Milestone set to build them against.",
        ),
      ).toBeVisible();
      fireEvent.click((await form()).getByRole("button", { name: "Generate" }));

      expect(await (await form()).findByRole("alert")).toHaveTextContent(
        "This Cycle has no Milestone set: choose one for it, or make one its default.",
      );
    } finally {
      await owner
        .updateTable("milestoneSets")
        .set({ isDefault: true })
        .where(
          "id",
          "in",
          defaults.map(({ id }) => id),
        )
        .execute();
    }
  });

  it("redirects a Pay group's old Generate address, keeping its Cycle, range and the list's search", async () => {
    const added = await addSchedulablePayGroup(owner, data, "PL");
    const { cycleId } = await addSupplementaryCycle(owner, data, added);
    renderAt(
      `/schedules/${added.payGroupId}/generate?q=payroll&cycle=${cycleId}&from=2027-01-01&to=2027-04-01`,
      data,
    );

    await waitFor(async () => expect(await shown("To")).toBe("Apr – Jun 2027"));
    expect(await shown("From")).toBe("Jan – Mar 2027");
    expect(location()).toBe(
      `/schedules/generate?payGroup=${added.payGroupId}&q=payroll&cycle=${cycleId}&from=2027-01-01&to=2027-04-01`,
    );
  });
});
