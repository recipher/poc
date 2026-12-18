import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { payDateMilestone, type Milestone } from "../lib/milestone-sets";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets";
import { location, renderAt } from "../test/render";
import { networkFailure, serverError } from "../test/server-action";

// The tests revert and Archive Milestone sets, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** Leaves only the seeded sets. */
afterEach(() => removeAddedMilestoneSets(owner));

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

const cutoff = milestone("Cutoff", { days: 3, role: "input-cutoff" });
const approval = milestone("Approval", { days: 1 });

/**
 * Adds a Weekly Internal set, "Busy", by Alice: version 1 the Pay date
 * alone, version 2 with Cutoff, version 3 with Cutoff and Approval. Its id.
 */
async function addBusy() {
  const added = await data.addMilestoneSet({
    name: "Busy",
    frequency: "weekly",
    kind: "internal",
    milestones: [payDateMilestone],
  });
  if (!added.ok) throw new Error(added.failure);
  const { id } = added.value;
  await data.saveMilestoneSet(id, {
    name: "Busy",
    milestones: [cutoff, payDateMilestone],
  });
  await data.saveMilestoneSet(id, {
    name: "Busy",
    milestones: [cutoff, approval, payDateMilestone],
  });
  return id;
}

const pane = () =>
  screen.findByRole("region", { name: "Selected milestone set" });

describe("/milestones/:id/versions", () => {
  it("is a tab of the set's page, after Used by and before Changes, keeping the query", async () => {
    const id = await addBusy();
    renderAt(`/milestones/${id}?q=busy`, data);

    const page = await screen.findByRole("article");
    const tabs = within(
      within(page).getByRole("navigation", { name: "Milestone set" }),
    ).getAllByRole("link");
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Used by",
      "Versions",
      "Changes",
    ]);
    expect(tabs[1]).toHaveAttribute(
      "href",
      `/milestones/${id}/versions?q=busy`,
    );
  });

  it("lists every version, newest first, each with when and by whom it was made, linking to it with the query", async () => {
    const id = await addBusy();
    renderAt(`/milestones/${id}/versions?q=busy`, data);

    const versions = within(
      await within(await pane()).findByRole("list", { name: "Versions" }),
    ).getAllByRole("listitem");
    expect(versions.map((version) => version.textContent)).toEqual([
      expect.stringMatching(/^Version 3\s*Latest.*Alice/),
      expect.stringMatching(/^Version 2.*Alice/),
      expect.stringMatching(/^Version 1.*Alice/),
    ]);
    expect(versions[1]).not.toHaveTextContent("Latest");
    expect(versions[0]!.querySelector("time")).toHaveAttribute("datetime");
    expect(
      within(versions[1]!).getByRole("link", { name: "Version 2" }),
    ).toHaveAttribute("href", `/milestones/${id}/versions/2?q=busy`);
  });

  it("says which version a revert came from", async () => {
    const id = await addBusy();
    await data.revertMilestoneSet(id, "1");
    renderAt(`/milestones/${id}/versions`, data);

    const [newest] = within(
      await within(await pane()).findByRole("list", { name: "Versions" }),
    ).getAllByRole("listitem");
    expect(newest).toHaveTextContent("Version 4");
    expect(newest).toHaveTextContent("Reverted from version 1");
  });

  it("lists a seeded default's two versions, by System", async () => {
    const { id } = await owner
      .selectFrom("milestoneSets")
      .select("id")
      .where("name", "=", "Weekly (internal)")
      .executeTakeFirstOrThrow();
    renderAt(`/milestones/${id}/versions`, data);

    const versions = within(
      await within(await pane()).findByRole("list", { name: "Versions" }),
    ).getAllByRole("listitem");
    expect(versions).toHaveLength(2);
    expect(versions[0]).toHaveTextContent(/Version 2.*System/);
    expect(versions[1]).toHaveTextContent(/Version 1.*System/);
  });

  it("is not found for a malformed id", async () => {
    renderAt("/milestones/not-an-id/versions", data);

    expect(
      await screen.findByRole("heading", { name: "Milestone set not found" }),
    ).toBeVisible();
  });
});

/** The version page's header, once it shows `name`. */
async function header(name: string) {
  const heading = await within(await pane()).findByRole("heading", {
    level: 2,
    name,
  });
  return heading.closest("header")!;
}

/** The details in `header`, by label. */
const detailsOf = (header: HTMLElement) =>
  Object.fromEntries(
    [...header.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling!.textContent,
    ]),
  );

/** The names of the Milestones the pane lists, in order. */
async function milestoneNames() {
  const list = within(await pane()).getByRole("list", { name: "Milestones" });
  return within(list)
    .getAllByRole("listitem")
    .map((row) => row.querySelector(".font-medium")!.textContent);
}

/** Reverts the open version, confirming. */
async function revert() {
  fireEvent.click(
    within(await pane()).getByRole("button", {
      name: "Revert to this version",
    }),
  );
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "Revert",
    }),
  );
}

describe("/milestones/:id/versions/:version", () => {
  it("shows an older version's Milestones read-only, in order with their gaps, marked as not the latest", async () => {
    const id = await addBusy();
    renderAt(`/milestones/${id}/versions/2?q=busy`, data);

    const actions = await header("Busy");
    expect(actions).toHaveTextContent("Older version");
    expect(detailsOf(actions)).toEqual({
      "Pay frequency": "Weekly",
      Kind: "Internal",
      Version: "Version 2",
      "Latest version": "Version 3",
      Made: expect.stringMatching(/^Alice, /),
    });
    expect(await milestoneNames()).toEqual(["Cutoff", "Pay date"]);
    expect(
      within(await pane()).getByText("3 days before Pay date"),
    ).toBeVisible();
    expect(within(await pane()).queryByRole("textbox")).toBeNull();
    expect(
      within(actions).queryByRole("link", { name: /Edit/ }),
    ).not.toBeInTheDocument();
    expect(
      within(await pane()).getByRole("link", { name: "All versions" }),
    ).toHaveAttribute("href", `/milestones/${id}/versions?q=busy`);
  });

  it("marks the latest version as the latest, with no Revert", async () => {
    const id = await addBusy();
    renderAt(`/milestones/${id}/versions/3`, data);

    const actions = await header("Busy");
    expect(actions).toHaveTextContent("Latest version");
    expect(await milestoneNames()).toEqual(["Cutoff", "Approval", "Pay date"]);
    expect(
      within(actions).queryByRole("button", {
        name: "Revert to this version",
      }),
    ).not.toBeInTheDocument();
  });

  it("shows a Milestone's Operations team Party", async () => {
    const id = await addBusy();
    await data.saveMilestoneSet(id, {
      name: "Busy",
      milestones: [
        { ...cutoff, legalEntity: false, operationsTeam: true },
        payDateMilestone,
      ],
    });
    renderAt(`/milestones/${id}/versions/4`, data);

    await header("Busy");
    expect(within(await pane()).getByText("Operations team")).toBeVisible();
  });

  it("opens from its row on the Versions tab", async () => {
    const id = await addBusy();
    renderAt(`/milestones/${id}/versions?q=busy`, data);

    fireEvent.click(
      await within(await pane()).findByRole("link", { name: "Version 1" }),
    );

    await waitFor(async () =>
      expect(await header("Busy")).toHaveTextContent("Older version"),
    );
    expect(await milestoneNames()).toEqual(["Pay date"]);
    expect(location()).toBe(`/milestones/${id}/versions/1?q=busy`);
  });

  it("says which version a revert came from", async () => {
    const id = await addBusy();
    await data.revertMilestoneSet(id, "1");
    renderAt(`/milestones/${id}/versions/4`, data);

    expect(detailsOf(await header("Busy"))).toEqual(
      expect.objectContaining({ "Reverted from": "Version 1" }),
    );
  });

  it("has no Revert on an Archived set", async () => {
    const id = await addBusy();
    await data.archiveMilestoneSet(id);
    renderAt(`/milestones/${id}/versions/1?archived`, data);

    const actions = await header("Busy");
    expect(within(actions).getByText("Archived")).toBeInTheDocument();
    expect(
      within(actions).queryByRole("button", {
        name: "Revert to this version",
      }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["an unknown version", "4"],
    ["version 0", "0"],
    ["a malformed version", "two"],
    ["a version with a leading zero", "01"],
  ])("is not found for %s, linking back to the list", async (_, version) => {
    const id = await addBusy();
    renderAt(`/milestones/${id}/versions/${version}?q=x`, data);

    expect(
      await screen.findByRole("heading", { name: "Milestone set not found" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "All milestone sets" }),
    ).toHaveAttribute("href", "/milestones?q=x");
  });

  it("is not found for a malformed id", async () => {
    renderAt("/milestones/not-an-id/versions/1", data);

    expect(
      await screen.findByRole("heading", { name: "Milestone set not found" }),
    ).toBeVisible();
  });
});

describe("reverting a Milestone set", () => {
  it("asks first, then shows the set's page with the old Milestones as a new version, keeping the query, with a toast", async () => {
    const id = await addBusy();
    renderAt(`/milestones/${id}/versions/2?q=busy`, data);
    await header("Busy");

    fireEvent.click(
      within(await pane()).getByRole("button", {
        name: "Revert to this version",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Revert Busy to version 2?",
    });
    expect(dialog).toHaveTextContent(
      "This makes a new version, the latest, with version 2’s milestones.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );

    await revert();

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Reverted Busy to version 2",
    );
    await waitFor(() => expect(location()).toBe(`/milestones/${id}?q=busy`));
    await waitFor(async () =>
      expect(detailsOf(await header("Busy"))).toEqual(
        expect.objectContaining({ "Latest version": "Version 4" }),
      ),
    );
    expect(await milestoneNames()).toEqual(["Cutoff", "Pay date"]);
  });

  it("records a Change saying it reverted, naming the new version", async () => {
    const id = await addBusy();
    renderAt(`/milestones/${id}/versions/2`, data);
    await header("Busy");
    await revert();
    await screen.findByRole("status");
    await waitFor(() => expect(location()).toBe(`/milestones/${id}`));

    fireEvent.click(
      await within(await pane()).findByRole("link", { name: "Changes" }),
    );
    const [change] = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(change).toHaveTextContent(/^Edited\s*Alice\s*Reverted to version 2/);
    expect(change).toHaveTextContent("Version 3 → Version 4");
  });

  it("says the set already matches a version whose Milestones the latest has, and writes nothing", async () => {
    const id = await addBusy();
    await data.revertMilestoneSet(id, "2");
    renderAt(`/milestones/${id}/versions/2?q=busy`, data);
    await header("Busy");

    await revert();

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Busy already matches version 2",
    );
    await waitFor(() => expect(location()).toBe(`/milestones/${id}?q=busy`));
    expect(await data.listMilestoneSetVersions(id)).toHaveLength(4);
  });

  it("refuses a version that fails today's rules, saying why", async () => {
    // A gap of 10 days, more than a Weekly pay period, as no edit could
    // make it now.
    const id = await addMilestoneSet(owner, {
      name: "Stale",
      frequency: "weekly",
      milestones: [milestone("Funding", { days: 10 }), payDateMilestone],
    });
    await data.saveMilestoneSet(id, {
      name: "Stale",
      milestones: [payDateMilestone],
    });
    renderAt(`/milestones/${id}/versions/1`, data);
    await header("Stale");

    await revert();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t revert Stale to version 1: Funding: Enter 0 to 7 days: no more than one weekly pay period",
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(await data.listMilestoneSetVersions(id)).toHaveLength(2);
    expect(location()).toBe(`/milestones/${id}/versions/1`);
  });

  it("refuses an Off-cycle version with a gap over 31 days, saying why", async () => {
    // A gap of 40 days, more than the Off-cycle pool allows, as no edit
    // could make it now.
    const id = await addMilestoneSet(owner, {
      name: "Stale bonus",
      frequency: null,
      milestones: [milestone("Funding", { days: 40 }), payDateMilestone],
    });
    await data.saveMilestoneSet(id, {
      name: "Stale bonus",
      milestones: [payDateMilestone],
    });
    renderAt(`/milestones/${id}/versions/1`, data);
    await header("Stale bonus");

    await revert();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t revert Stale bonus to version 1: Funding: Enter 0 to 31 days: no more than 31 days for an off-cycle",
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(await data.listMilestoneSetVersions(id)).toHaveLength(2);
    expect(location()).toBe(`/milestones/${id}/versions/1`);
  });

  it("refuses a set Archived meanwhile, saying why, and shows its page", async () => {
    const id = await addBusy();
    renderAt(`/milestones/${id}/versions/1`, data);
    await header("Busy");
    // Archived by someone else since the page loaded.
    await data.archiveMilestoneSet(id);

    await revert();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t revert Busy to version 1: it’s archived now",
    );
    await waitFor(() => expect(location()).toBe(`/milestones/${id}`));
    expect(
      await within(await pane()).findByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
    expect(await data.listMilestoneSetVersions(id)).toHaveLength(3);
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])(
    "keeps the page as it was when %s, with an error toast",
    async (_, server) => {
      const id = await addBusy();
      renderAt(`/milestones/${id}/versions/1`, data, { server });
      await header("Busy");

      await revert();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn’t revert Busy: something went wrong. Try again.",
      );
      expect(screen.queryByRole("status")).toBeNull();
      expect(location()).toBe(`/milestones/${id}/versions/1`);
    },
  );
});
