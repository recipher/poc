import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { monthlyPayGroup } from "../test/pay-groups";
import { location, renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules";
import { networkFailure, serverError } from "../test/server-action";
import { expectNoToast } from "../test/toasts";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// The tests Archive and restore Legal Entities and Archive an Account, so
// they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher(),
);

const recipherLtd = "01KJ4M8Z2B3W5Q6R7T8V9XYZA1";
const brightsideInc = "01KJK1WYRTYSDK9DYGNKH26GH0";
const brightside = "01KHA4R700G65WGGBC6TEJW7C0";

/** Some cases Archive an Account or a Legal Entity. */
afterEach(async () => {
  await owner
    .updateTable("accountCopies")
    .set({ archived: false })
    .where("archived", "=", true)
    .execute();
  await owner
    .updateTable("legalEntities")
    .set({ archived: false })
    .where("archived", "=", true)
    .execute();
});

const pane = () =>
  screen.getByRole("region", { name: "Selected legal entity" });

/** The open Legal Entity's header, above its tabs. */
const header = () =>
  within(pane()).getByRole("heading", { level: 2 }).closest("header")!;

/** The legal names the list shows, once it shows. */
async function listed() {
  const column = await screen.findByRole("region", { name: "Legal Entities" });
  return within(column)
    .queryAllByRole("listitem")
    .map((row) => row.textContent);
}

/** Archives the open Legal Entity, confirming. */
async function archive() {
  fireEvent.click(within(header()).getByRole("button", { name: "Archive" }));
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "Archive",
    }),
  );
}

describe("a Legal Entity's page", () => {
  it("has Edit, keeping the query, and Archive", async () => {
    renderAt(`/entities/${recipherLtd}?q=recipher`, data);
    await screen.findByRole("heading", { name: "Recipher Ltd" });

    expect(within(pane()).getByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      `/entities/${recipherLtd}/edit?q=recipher`,
    );
    expect(
      within(header()).getByRole("button", { name: "Archive" }),
    ).toBeInTheDocument();
    expect(
      within(header()).queryByRole("button", { name: "Restore" }),
    ).not.toBeInTheDocument();
  });

  it("has only Restore once Archived", async () => {
    await data.archiveLegalEntity(recipherLtd);
    renderAt(`/entities/${recipherLtd}`, data);
    await screen.findByRole("heading", { name: "Recipher Ltd" });

    expect(
      within(header()).getByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
    expect(
      within(pane()).queryByRole("link", { name: "Edit" }),
    ).not.toBeInTheDocument();
    expect(
      within(header()).queryByRole("button", { name: "Archive" }),
    ).not.toBeInTheDocument();
  });

  it("shows no toast when its address is opened", async () => {
    renderAt(`/entities/${recipherLtd}`, data);
    await screen.findByRole("heading", { name: "Recipher Ltd" });

    await expectNoToast();
  });
});

describe("archiving a Legal Entity", () => {
  it("asks to confirm, then shows it Archived and gone from the list, keeping the query, with a toast", async () => {
    renderAt(`/entities/${recipherLtd}?q=recipher`, data);
    await screen.findByRole("heading", { name: "Recipher Ltd" });
    expect((await listed()).join()).toContain("Recipher Ltd");

    fireEvent.click(within(header()).getByRole("button", { name: "Archive" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Archive Recipher Ltd?",
    });
    expect(dialog).toHaveTextContent(
      "It leaves the list of legal entities but still opens by its link. You can restore it from Show archived.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(within(header()).queryByText("Archived")).not.toBeInTheDocument();

    await archive();

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Archived Recipher Ltd",
    );
    await waitFor(() =>
      expect(within(header()).getByText("Archived")).toBeInTheDocument(),
    );
    expect(
      within(header()).getByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
    await waitFor(async () =>
      expect((await listed()).join()).not.toContain("Recipher Ltd"),
    );
    expect(location()).toBe(`/entities/${recipherLtd}?q=recipher`);
  });

  it("shows a toast when Archived from its Changes, then its page's Pay groups, keeping only the list's query", async () => {
    renderAt(
      `/entities/${recipherLtd}/changes?q=recipher&changes-page=1`,
      data,
    );
    await screen.findByRole("heading", { name: "Recipher Ltd" });

    await archive();

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Archived Recipher Ltd",
    );
    expect(await within(header()).findByText("Archived")).toBeInTheDocument();
    await waitFor(() =>
      expect(location()).toBe(`/entities/${recipherLtd}?q=recipher`),
    );
    expect(
      within(pane()).getByRole("link", { name: "Pay groups" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("is allowed when the Account it belongs to is Archived", async () => {
    await owner
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", brightside)
      .execute();
    renderAt(`/entities/${brightsideInc}`, data);
    await screen.findByRole("heading", { name: "Brightside Homes, Inc." });

    await archive();

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Archived Brightside Homes, Inc.",
    );
    expect(await data.findLegalEntity(brightsideInc)).toMatchObject({
      archived: true,
    });
  });

  it("says it discards its Pay groups' Drafts, only when they have any", async () => {
    // Friday 11 December 2026, so Dec 2026 is the first Pay period.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
    try {
      const { legalEntityId, payGroupId, milestoneSetId } =
        await addSchedulablePayGroup(owner, data, "LV");
      const second = await data.addPayGroup(legalEntityId, {
        ...monthlyPayGroup,
        name: "Second",
        milestoneSetId,
      });
      if (!second.ok) throw new Error(second.failure);
      await data.addPayGroup(legalEntityId, {
        ...monthlyPayGroup,
        name: "Third",
        milestoneSetId,
      });
      await holdCountryYears(owner, "LV", { 2026: {}, 2027: {} });
      await data.generateSchedules(regularCycleOf(payGroupId), {
        from: "2026-12-01",
        to: "2027-02-01",
      });
      await data.generateSchedules(regularCycleOf(second.value.id), {
        from: "2026-12-01",
        to: "2026-12-01",
      });
      renderAt(`/entities/${legalEntityId}`, data);
      await screen.findByRole("heading", { level: 2 });

      fireEvent.click(
        within(header()).getByRole("button", { name: "Archive" }),
      );
      expect(await screen.findByRole("dialog")).toHaveTextContent(
        "It discards 4 draft schedules across 2 pay groups, which restoring won’t bring back.",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts its Drafts across the Cycles of its Pay groups", async () => {
    // Friday 11 December 2026, so Dec 2026 is the first Pay period.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
    try {
      const added = await addSchedulablePayGroup(owner, data, "MT");
      const second = await data.addPayGroup(added.legalEntityId, {
        ...monthlyPayGroup,
        name: "Second",
        milestoneSetId: added.milestoneSetId,
      });
      if (!second.ok) throw new Error(second.failure);
      await holdCountryYears(owner, "MT", { 2026: {}, 2027: {} });
      const { cycle } = await addSupplementaryCycle(owner, data, added);
      await data.generateSchedules(cycle, {
        from: "2026-10-01",
        to: "2027-01-01",
      });
      await data.generateSchedules(regularCycleOf(added.payGroupId), {
        from: "2026-12-01",
        to: "2026-12-01",
      });
      await data.generateSchedules(regularCycleOf(second.value.id), {
        from: "2026-12-01",
        to: "2026-12-01",
      });
      renderAt(`/entities/${added.legalEntityId}`, data);
      await screen.findByRole("heading", { level: 2 });

      fireEvent.click(
        within(header()).getByRole("button", { name: "Archive" }),
      );
      expect(await screen.findByRole("dialog")).toHaveTextContent(
        "It discards 4 draft schedules across 3 cycles in 2 pay groups, which restoring won’t bring back.",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("says nothing of Drafts when there are none", async () => {
    const { legalEntityId } = await addSchedulablePayGroup(owner, data, "EE");
    renderAt(`/entities/${legalEntityId}`, data);
    await screen.findByRole("heading", { level: 2 });

    fireEvent.click(within(header()).getByRole("button", { name: "Archive" }));

    expect(await screen.findByRole("dialog")).not.toHaveTextContent("draft");
  });
});

describe("restoring a Legal Entity", () => {
  it("restores it without asking, back into the list, with a toast", async () => {
    await data.archiveLegalEntity(recipherLtd);
    renderAt(`/entities/${recipherLtd}?q=recipher`, data);
    await screen.findByRole("heading", { name: "Recipher Ltd" });
    expect((await listed()).join()).not.toContain("Recipher Ltd");

    fireEvent.click(within(header()).getByRole("button", { name: "Restore" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Restored Recipher Ltd",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(async () =>
      expect((await listed()).join()).toContain("Recipher Ltd"),
    );
    expect(within(header()).queryByText("Archived")).not.toBeInTheDocument();
    expect(
      within(header()).getByRole("button", { name: "Archive" }),
    ).toBeInTheDocument();
  });

  it("is allowed when the Account it belongs to is Archived", async () => {
    await data.archiveLegalEntity(brightsideInc);
    await owner
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", brightside)
      .execute();
    renderAt(`/entities/${brightsideInc}`, data);
    await screen.findByRole("heading", { name: "Brightside Homes, Inc." });

    fireEvent.click(within(header()).getByRole("button", { name: "Restore" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Restored Brightside Homes, Inc.",
    );
  });
});

describe("an Archive or restore that fails unexpectedly", () => {
  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])(
    "keeps an Archive's page as it was when %s, with an error toast",
    async (_, server) => {
      renderAt(`/entities/${recipherLtd}`, data, { server });
      await screen.findByRole("heading", { name: "Recipher Ltd" });

      await archive();

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn’t archive Recipher Ltd: something went wrong. Try again.",
      );
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(within(header()).queryByText("Archived")).not.toBeInTheDocument();
      expect(
        within(header()).getByRole("button", { name: "Archive" }),
      ).toBeInTheDocument();
    },
  );

  it("keeps a restore's page as it was when the server fails, with an error toast", async () => {
    await data.archiveLegalEntity(recipherLtd);
    renderAt(`/entities/${recipherLtd}`, data, { server: serverError });
    await screen.findByRole("heading", { name: "Recipher Ltd" });

    fireEvent.click(within(header()).getByRole("button", { name: "Restore" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t restore Recipher Ltd: something went wrong. Try again.",
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(within(header()).getByText("Archived")).toBeInTheDocument();
  });
});
