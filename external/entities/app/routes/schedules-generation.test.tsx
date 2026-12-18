import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  fundingByOperationsTeam,
  holdCountryYears,
} from "../test/schedules";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// The tests add Legal Entities, generate their Schedules and approve
// them, so they get their own database, each in a Country of its own with
// a small invented calendar.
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

/** Generates the Pay group's Schedules from `from` to `to`: the Generation's id. */
async function generate(payGroupId: string, from: string, to: string) {
  const generated = await data.generateSchedules(regularCycleOf(payGroupId), {
    from,
    to,
  });
  if (!generated.ok) throw new Error(generated.failure);
  return generated.value.id;
}

/** Approves every Draft of the Pay group, through the data. */
async function approveAll(payGroupId: string) {
  const ids = (await data.listSchedules(payGroupId)).flatMap(({ draft }) =>
    draft ? [draft.id] : [],
  );
  const approved = await data.approveSchedules(payGroupId, ids);
  if (!approved.ok) throw new Error(approved.failure);
}

/** The opened Generation's result. */
async function result() {
  return within(
    await within(await pane()).findByRole("region", { name: "Result" }),
  );
}

/** The result's list headed `heading`, each item's text. */
async function listed(heading: string) {
  const section = (await result())
    .getByRole("heading", { name: heading })
    .closest("section")!;
  return within(section)
    .getAllByRole("listitem")
    .map((item) => item.textContent);
}

/** The Generations listed, each one's text, newest first. */
async function generations() {
  const list = await within(await pane()).findByRole("list", {
    name: "Generations",
  });
  return within(list)
    .getAllByRole("link")
    .map((link) => link.textContent);
}

describe("/schedules/:payGroupId/generations/:generationId", () => {
  it("lists the periods it drafted, each New, and those it skipped, with why", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "HU");
    await holdCountryYears(owner, "HU", { 2026: {} });
    const id = await generate(payGroupId, "2026-12-01", "2027-02-01");
    renderAt(`/schedules/${payGroupId}/generations/${id}`, data);

    expect(await listed("Drafted")).toEqual(["Dec 2026 · New · Draft"]);
    expect(await listed("Skipped")).toEqual([
      "Jan 2027 · HU 2027",
      "Feb 2027 · HU 2027",
    ]);
    expect(
      (await result()).queryByRole("heading", { name: "Unchanged" }),
    ).not.toBeInTheDocument();
  });

  it("skips a period whose Milestone needs the Operations team when its Legal Entity has none", async () => {
    const { payGroupId, legalEntityId, milestoneSetId } =
      await addSchedulablePayGroup(owner, data, "LT");
    await owner
      .updateTable("legalEntities")
      .set({ operationsTeamId: null })
      .where("id", "=", legalEntityId)
      .execute();
    await holdCountryYears(owner, "LT", { 2026: {}, 2027: {} });
    await fundingByOperationsTeam(data, milestoneSetId);
    const id = await generate(payGroupId, "2026-12-01", "2026-12-01");
    renderAt(`/schedules/${payGroupId}/generations/${id}`, data);

    expect(await listed("Skipped")).toEqual(["Dec 2026 · No operations team"]);
  });

  it("says what has become of each Draft since: approved, replaced by a later Generation, or still a Draft", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "HR");
    await holdCountryYears(owner, "HR", { 2026: {}, 2027: {} });
    const first = await generate(payGroupId, "2026-12-01", "2027-02-01");
    const [december] = await data.listSchedules(payGroupId);
    const approved = await data.approveSchedules(payGroupId, [
      december!.draft!.id,
    ]);
    expect(approved.ok).toBe(true);
    // Fri 29 Jan, where January's Pay date lands, is a Holiday now.
    await holdCountryYears(
      owner,
      "HR",
      { 2026: {}, 2027: { "A Holiday": "2027-01-29" } },
      2,
    );
    const second = await generate(payGroupId, "2027-01-01", "2027-02-01");
    renderAt(`/schedules/${payGroupId}/generations/${first}`, data);

    expect(await listed("Drafted")).toEqual([
      "Dec 2026 · New · Approved as version 1",
      "Jan 2027 · New · Replaced",
      "Feb 2027 · New · Draft",
    ]);

    fireEvent.click(
      await within(await pane()).findByRole("link", {
        name: /^RegularJan 2027 – Feb 2027/,
      }),
    );

    await vi.waitFor(() =>
      expect(location()).toBe(`/schedules/${payGroupId}/generations/${second}`),
    );
    expect(await listed("Drafted")).toEqual(["Jan 2027 · New · Draft"]);
    expect(await listed("Unchanged")).toEqual([
      "Feb 2027 · Matches its draft · Draft",
    ]);
  });

  it("marks a Draft that replaces Live, and one discarded when a later Generation found its period matching Live", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "SI");
    await holdCountryYears(owner, "SI", { 2026: {}, 2027: {} });
    await generate(payGroupId, "2026-12-01", "2026-12-01");
    await approveAll(payGroupId);
    // Thu 31 Dec, December's Pay date, is a Holiday for a while.
    await holdCountryYears(
      owner,
      "SI",
      { 2026: { "A Holiday": "2026-12-31" }, 2027: {} },
      2,
    );
    const replacing = await generate(payGroupId, "2026-12-01", "2026-12-01");
    await holdCountryYears(owner, "SI", { 2026: {}, 2027: {} }, 3);
    const matching = await generate(payGroupId, "2026-12-01", "2026-12-01");
    renderAt(`/schedules/${payGroupId}/generations/${replacing}`, data);

    expect(await listed("Drafted")).toEqual([
      "Dec 2026 · Replaces version 1 · Discarded",
    ]);

    fireEvent.click(
      (
        await within(await pane()).findAllByRole("link", {
          name: /^RegularDec 2026/,
        })
      )[0]!,
    );

    await vi.waitFor(() =>
      expect(location()).toBe(
        `/schedules/${payGroupId}/generations/${matching}`,
      ),
    );
    expect(await listed("Unchanged")).toEqual(["Dec 2026 · Matches Live"]);
    expect(
      (await result()).queryByRole("button", { name: /^Approve/ }),
    ).not.toBeInTheDocument();
  });

  it("approves its Drafts through the same confirmation, landing on the grid, and says so after", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "LU");
    await holdCountryYears(owner, "LU", { 2026: {}, 2027: {} });
    const id = await generate(payGroupId, "2026-12-01", "2027-01-01");
    renderAt(`/schedules/${payGroupId}/generations/${id}?q=payroll`, data);

    fireEvent.click(
      (await result()).getByRole("button", { name: "Approve its 2 drafts…" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Approve 2: 2 new, 0 replace Live",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Approve" }));

    const grid = await within(await pane()).findByRole("table", {
      name: "Schedules",
    });
    await vi.waitFor(() =>
      expect(location()).toBe(`/schedules/${payGroupId}?q=payroll`),
    );
    const [december, january] = within(grid)
      .getAllByRole("row")
      .filter((row) => row.querySelector("[data-pay-period]"));
    await vi.waitFor(() => {
      expect(december).toHaveAttribute("data-status", "live");
      expect(january).toHaveAttribute("data-status", "live");
    });

    fireEvent.click(
      within(await pane()).getByRole("link", { name: "Generations" }),
    );
    fireEvent.click(
      await within(await pane()).findByRole("link", {
        name: /^RegularDec 2026 – Jan 2027/,
      }),
    );

    expect(await listed("Drafted")).toEqual([
      "Dec 2026 · New · Approved as version 1",
      "Jan 2027 · New · Approved as version 1",
    ]);
  });

  it("approves a Supplementary cycle's Generation's Drafts from its result", async () => {
    const added = await addSchedulablePayGroup(owner, data, "MT");
    await holdCountryYears(owner, "MT", { 2026: {}, 2027: {} });
    const { cycle } = await addSupplementaryCycle(owner, data, added, {
      name: "Quarterly bonus",
    });
    const generated = await data.generateSchedules(cycle, {
      from: "2026-10-01",
      to: "2027-01-01",
    });
    if (!generated.ok) throw new Error(generated.failure);
    renderAt(
      `/schedules/${added.payGroupId}/generations/${generated.value.id}`,
      data,
    );

    fireEvent.click(
      (await result()).getByRole("button", { name: "Approve its 2 drafts…" }),
    );
    fireEvent.click(
      within(
        await screen.findByRole("dialog", {
          name: "Approve 2: 2 new, 0 replace Live",
        }),
      ).getByRole("button", { name: "Approve" }),
    );

    await vi.waitFor(async () =>
      expect(
        (await data.listCycleSchedules(cycle)).map(
          ({ versions }) => versions.length,
        ),
      ).toEqual([1, 1]),
    );
  });

  it("goes to the grid from View", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "SK");
    await holdCountryYears(owner, "SK", { 2026: {} });
    const id = await generate(payGroupId, "2026-12-01", "2026-12-01");
    renderAt(`/schedules/${payGroupId}/generations/${id}?q=payroll`, data);

    fireEvent.click((await result()).getByRole("link", { name: "View" }));

    expect(
      await within(await pane()).findByRole("table", { name: "Schedules" }),
    ).toBeVisible();
    expect(location()).toBe(`/schedules/${payGroupId}?q=payroll`);
  });
});

describe("/schedules/:payGroupId/generations", () => {
  it("lists the Generations newest first, each with its range, what it drafted, who ran it, when, and its counts", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "EE");
    // Nothing held for 2027 at first, so Jan to Dec 2027 are skipped.
    await holdCountryYears(owner, "EE", { 2026: {} });
    await generate(payGroupId, "2026-12-01", "2027-12-01");
    // Then 2027, but not 2028, which Dec 2027's dates don't need.
    await holdCountryYears(owner, "EE", { 2027: {} });
    await generate(payGroupId, "2026-12-01", "2027-12-01");
    renderAt(`/schedules/${payGroupId}/generations`, data);

    const [newest, oldest] = await generations();
    expect(newest).toMatch(
      /^RegularDec 2026 – Dec 2027Generated Jan – Dec 27Alice, \d{1,2} \w{3} \d{4}, \d\d:\d\d · 12 drafted, 1 unchanged, 0 skipped$/,
    );
    expect(oldest).toMatch(
      /^RegularDec 2026 – Dec 2027Generated Dec 26Alice, .* · 1 drafted, 0 unchanged, 12 skipped$/,
    );
    expect(
      within(await pane())
        .getByRole("navigation", { name: "Pay group" })
        .querySelector("[aria-current]"),
    ).toHaveTextContent("Generations");
    expect(
      within(await pane()).queryByRole("region", { name: "Result" }),
    ).not.toBeInTheDocument();
  });

  it("summarises what a Generation drafted in back-to-back runs", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "GR");
    await holdCountryYears(owner, "GR", { 2026: {}, 2027: {} });
    await generate(payGroupId, "2027-01-01", "2027-03-01");
    await approveAll(payGroupId);
    // Wed 31 Mar 2027, March's Pay date, is a Holiday now.
    await holdCountryYears(
      owner,
      "GR",
      { 2026: {}, 2027: { "A Holiday": "2027-03-31" } },
      2,
    );
    await generate(payGroupId, "2026-12-01", "2027-04-01");
    renderAt(`/schedules/${payGroupId}/generations`, data);

    const [newest] = await generations();
    expect(newest).toMatch(
      /^RegularDec 2026 – Apr 2027Generated Dec 26, Mar – Apr 27/,
    );
  });

  it("says when there are none yet", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "RO");
    renderAt(`/schedules/${payGroupId}/generations`, data);

    expect(
      await within(await pane()).findByText("No generations yet."),
    ).toBeVisible();
  });
});
