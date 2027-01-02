import { testDb } from "@poc/db/testing";
import { findToast } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { trackDataOf } from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  offCycleEvent,
  offCycleRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  supplementaryCycleEvent,
  supplementaryCycleRecord,
} from "../test/events.ts";
import { contextOf, renderAt } from "../test/render";
import { action as milestonesAction } from "./pay-run-milestones";

const db = await testDb<DB>();
const track = trackDataOf(db);

type Kind = "regular" | "supplementary" | "off-cycle";

async function received(name: string, kind: Kind = "regular") {
  const account = accountRecord({ name: `${name} Account` });
  const legalEntity = legalEntityRecord({
    legalName: `${name} Ltd`,
    accountId: account.id,
  });
  const payGroup = payGroupRecord({ legalEntityId: legalEntity.id, name });
  const supplementaryCycle = supplementaryCycleRecord({
    payGroupId: payGroup.id,
  });
  const offCycle = offCycleRecord({ payGroupId: payGroup.id });
  await receive(db, accountEvent("Account added", account));
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  await receive(db, payGroupEvent("Pay group added", payGroup));
  await receive(
    db,
    supplementaryCycleEvent("Supplementary cycle added", supplementaryCycle),
  );
  await receive(db, offCycleEvent("Off-cycle added", offCycle));
  await receive(
    db,
    scheduleEvent(
      scheduleRecord({
        payGroupId: payGroup.id,
        ...(kind === "supplementary" && {
          supplementaryCycleId: supplementaryCycle.id,
        }),
        ...(kind === "off-cycle" && {
          offCycleId: offCycle.id,
          periodFirstDay: null,
          periodLastDay: null,
        }),
      }),
    ),
  );
  const { id } = (
    await Promise.all([
      track.listPayRuns({ view: "active" }),
      track.listPayRuns({ view: "historical" }),
    ])
  )
    .flat()
    .find((listed) => listed.payGroup.id === payGroup.id)!;
  const payRun = (await track.readPayRun(id))!;
  return {
    payRun,
    account,
    legalEntity,
    payGroup,
    supplementaryCycle,
    offCycle,
  };
}

async function archiveOffCycle(offCycle: ReturnType<typeof offCycleRecord>) {
  await receive(
    db,
    offCycleEvent("Off-cycle archived", {
      ...offCycle,
      archived: true,
      version: offCycle.version + 1,
    }),
  );
}

async function header(name: string) {
  return (await screen.findByRole("heading", { level: 2, name })).closest(
    "header",
  )!;
}

async function row(name: string) {
  const table = await screen.findByRole("table", { name: "Milestones" });
  const found = within(table)
    .getAllByRole("row")
    .find((row) => within(row).queryByRole("cell", { name }));
  if (!found) throw new Error(`No row for ${name}`);
  return found;
}

async function trigger(name: string) {
  return within(await row(name)).getByRole("button", {
    name: `State of ${name}`,
  });
}

async function openStateMenu(name: string) {
  fireEvent.keyDown(await trigger(name), { key: "Enter" });
  return screen.findByRole("menu");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-04T09:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a Pay run whose Off-cycle is Archived", () => {
  it("heads its page Cancelled and Archived, its state menus disabled", async () => {
    const { payRun, offCycle } = await received("Called off", "off-cycle");
    await archiveOffCycle(offCycle);
    renderAt(`/pay-runs/${payRun.id}`, { db });

    const badges = within(await header("Called off"));
    expect(badges.getByText("Cancelled")).toBeVisible();
    expect(badges.getByText("Archived")).toBeVisible();
    expect(await trigger("Inputs due")).toBeDisabled();
    expect(await trigger("Pay date")).toBeDisabled();
  });

  it("heads an already-Completed one Completed and Archived", async () => {
    const { payRun, offCycle } = await received("Done before", "off-cycle");
    for (const { id } of payRun.milestones) {
      await track.moveMilestone(payRun.id, id, { state: "completed" });
    }
    await archiveOffCycle(offCycle);
    renderAt(`/pay-runs/${payRun.id}`, { db });

    const badges = within(await header("Done before"));
    expect(badges.getByText("Completed")).toBeVisible();
    expect(badges.getByText("Archived")).toBeVisible();
    expect(badges.queryByText("Cancelled")).toBeNull();
    expect(await trigger("Inputs due")).toBeDisabled();
  });

  it("refuses a move posted to the tab, saying to Restore the Off-cycle", async () => {
    const { payRun, offCycle } = await received("Posted anyway", "off-cycle");
    await archiveOffCycle(offCycle);
    const form = new FormData();
    form.set("milestoneId", payRun.milestones[0]!.id);
    form.set("state", "completed");

    const answer = await milestonesAction({
      request: new Request(`http://track/pay-runs/${payRun.id}`, {
        method: "post",
        body: form,
      }),
      params: { payRunId: payRun.id },
      context: contextOf({ db }),
    } as never);

    expect(answer).toMatchObject({
      data: { refused: "offCycleArchived" },
      init: { status: 409 },
    });
    expect((await track.readPayRun(payRun.id))!.milestones[0]!.state).toBe(
      "pending",
    );
  });
});

describe("a Pay run whose Off-cycle is Archived while its page is open", () => {
  it("says in a toast why a move is refused, closing the dialog that asked", async () => {
    const { payRun, offCycle } = await received("Called off", "off-cycle");
    renderAt(`/pay-runs/${payRun.id}`, { db });
    fireEvent.keyDown(await trigger("Inputs due"), { key: "Enter" });
    fireEvent.click(
      await screen.findByRole("menuitemradio", { name: "Blocked…" }),
    );
    const dialog = await screen.findByRole("dialog");
    await archiveOffCycle(offCycle);

    fireEvent.change(within(dialog).getByRole("textbox"), {
      target: { value: "Waiting" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Mark Blocked" }),
    );

    expect(await findToast("alert")).toHaveTextContent(
      "Couldn’t mark Inputs due Blocked: its Off-cycle is Archived. Restore it in Entities first.",
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(async () =>
      expect(await trigger("Inputs due")).toBeDisabled(),
    );
  });
});

describe("a Pay run under another Archived parent", () => {
  const archives = {
    Account: ({ account }: Awaited<ReturnType<typeof received>>) =>
      accountEvent("Account archived", {
        ...account,
        archived: true,
        version: 2,
      }),
    "Legal Entity": ({ legalEntity }: Awaited<ReturnType<typeof received>>) =>
      legalEntityEvent("Legal Entity archived", {
        ...legalEntity,
        archived: true,
        version: 2,
      }),
    "Pay group": ({ payGroup }: Awaited<ReturnType<typeof received>>) =>
      payGroupEvent("Pay group archived", {
        ...payGroup,
        archived: true,
        version: 2,
      }),
    "Supplementary cycle": ({
      supplementaryCycle,
    }: Awaited<ReturnType<typeof received>>) =>
      supplementaryCycleEvent("Supplementary cycle archived", {
        ...supplementaryCycle,
        archived: true,
        version: 2,
      }),
  };

  for (const [parent, archive] of Object.entries(archives)) {
    it(`badges it Archived under an Archived ${parent}, its state menus enabled`, async () => {
      const name = `Under ${parent}`;
      const parts = await received(name, "supplementary");
      await receive(db, archive(parts));
      renderAt(`/pay-runs/${parts.payRun.id}`, { db });

      const badges = within(await header(name));
      expect(badges.getByText("Not started")).toBeVisible();
      expect(badges.getByText("Archived")).toBeVisible();
      expect(badges.queryByText("Cancelled")).toBeNull();
      expect(await trigger("Inputs due")).toBeEnabled();
    });
  }

  it("shows no Archived badge while every parent is current", async () => {
    const { payRun } = await received("All current");
    renderAt(`/pay-runs/${payRun.id}`, { db });

    expect(
      within(await header("All current")).queryByText("Archived"),
    ).toBeNull();
  });
});

describe("editing a reason", () => {
  it("offers Edit reason only on a Blocked or Skipped Milestone", async () => {
    const { payRun } = await received("Offered");
    await track.moveMilestone(payRun.id, payRun.milestones[1]!.id, {
      state: "skipped",
      reason: "Not this month",
    });
    renderAt(`/pay-runs/${payRun.id}`, { db });

    expect(
      within(await openStateMenu("Payroll approved")).getByRole("menuitem", {
        name: "Edit reason…",
      }),
    ).toBeVisible();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(
      within(await openStateMenu("Inputs due")).queryByRole("menuitem", {
        name: "Edit reason…",
      }),
    ).toBeNull();
  });

  it("reopens the dialog with the reason held, saving the edit in the same state", async () => {
    const { payRun } = await received("Edited");
    await track.moveMilestone(payRun.id, payRun.milestones[1]!.id, {
      state: "blocked",
      reason: "Waiting on the bank",
    });
    renderAt(`/pay-runs/${payRun.id}`, { db });

    fireEvent.click(
      within(await openStateMenu("Payroll approved")).getByRole("menuitem", {
        name: "Edit reason…",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Edit why Payroll approved is Blocked",
    });
    const reason = within(dialog).getByRole("textbox", { name: "Reason" });
    expect(reason).toHaveValue("Waiting on the bank");
    fireEvent.change(reason, { target: { value: "The bank replied: Friday" } });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Save reason" }),
    );

    await waitFor(async () =>
      expect(
        within(await row("Payroll approved"))
          .getAllByRole("cell")
          .map((cell) => cell.textContent),
      ).toEqual([
        "Payroll approved",
        "",
        "25 Jan 2027",
        "Blocked",
        "",
        "The bank replied: Friday",
      ]),
    );
    const [latest] = (await track.readPayRunHistory(payRun.id))!.changes;
    expect(latest).toMatchObject({
      kind: "edited",
      after: { reason: "The bank replied: Friday" },
    });
  });
});
