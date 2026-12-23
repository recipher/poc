import { testDb } from "@poc/db/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { trackDataOf } from "../test/data.ts";
import {
  legalEntityEvent,
  legalEntityRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  testId,
} from "../test/events.ts";
import { contextOf, location, renderAt } from "../test/render";
import { action as milestonesAction } from "./pay-run-milestones";

// An Administrator records progress on a Pay run's Milestones from its
// Milestones tab, and reads it back in the list, the header and the
// Changes tab.

const db = await testDb<DB>();
const track = trackDataOf(db);

/** An Account Owner's grants on their Account. */
const ownerGrants = { "account:01KH0000000000000000000AC1": ["owner"] };

/** A Pay run of a fresh Pay group, named `name`, received: its id. */
async function payRunReceived(name: string, payDate = "2027-01-29") {
  const legalEntity = legalEntityRecord({ legalName: `${name} Ltd` });
  const payGroup = payGroupRecord({ legalEntityId: legalEntity.id, name });
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  await receive(db, payGroupEvent("Pay group added", payGroup));
  await receive(
    db,
    scheduleEvent(scheduleRecord({ payGroupId: payGroup.id, payDate })),
  );
  const payRun = (await track.listPayRuns()).find(
    (listed) => listed.payGroup.id === payGroup.id,
  )!;
  return (await track.readPayRun(payRun.id))!;
}

/** The Milestones tab's row of the Milestone `name`, once it shows. */
async function row(name: string) {
  const table = await screen.findByRole("table", { name: "Milestones" });
  const found = within(table)
    .getAllByRole("row")
    .find((row) => within(row).queryByRole("cell", { name }));
  if (!found) throw new Error(`No row for ${name}`);
  return found;
}

/** The Milestone `name`'s state menu's items, once it opens. */
async function openStateMenu(name: string) {
  fireEvent.keyDown(
    within(await row(name)).getByRole("button", { name: `State of ${name}` }),
    { key: "Enter" },
  );
  return screen.findByRole("menu");
}

/** Chooses `state` from the Milestone `name`'s state menu. */
async function choose(name: string, state: string) {
  fireEvent.click(
    within(await openStateMenu(name)).getByRole("menuitemradio", {
      name: state,
    }),
  );
}

/** The Milestone `name`'s row's cells' text. */
async function cells(name: string) {
  return within(await row(name))
    .getAllByRole("cell")
    .map((cell) => cell.textContent);
}

/** Waits for the Milestone `name`'s row's cells to read `expected`. */
async function expectCells(name: string, expected: unknown) {
  await waitFor(async () => expect(await cells(name)).toEqual(expected));
}

beforeEach(() => {
  // The Milestones are planned in January 2027: none is Overdue yet.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-04T09:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the Milestone state menu", () => {
  it("offers every state, the current one checked", async () => {
    const payRun = await payRunReceived("Menu staff");
    renderAt(`/pay-runs/${payRun.id}`, { db });

    const menu = await openStateMenu("Inputs due");
    expect(
      within(menu)
        .getAllByRole("menuitemradio")
        .map((item) => [item.textContent, item.getAttribute("aria-checked")]),
    ).toEqual([
      ["Pending", "true"],
      ["In progress", "false"],
      ["Blocked…", "false"],
      ["Completed", "false"],
      ["Skipped…", "false"],
    ]);
  });

  it("saves In progress and Completed at once, Completed with its time and Author", async () => {
    const payRun = await payRunReceived("Quick staff");
    renderAt(`/pay-runs/${payRun.id}`, { db });

    await choose("Inputs due", "In progress");
    await expectCells("Inputs due", [
      "Inputs due",
      "18 Jan 2027",
      "In progress",
      "",
      "",
    ]);

    await choose("Inputs due", "Completed");
    await expectCells("Inputs due", [
      "Inputs due",
      "18 Jan 2027",
      "Completed",
      "4 Jan 2027, by A User",
      "",
    ]);

    await choose("Inputs due", "Pending");
    await expectCells("Inputs due", [
      "Inputs due",
      "18 Jan 2027",
      "Pending",
      "",
      "",
    ]);
  });

  it("asks for a reason in a dialog for Blocked, saving it with the reason", async () => {
    const payRun = await payRunReceived("Blocked staff");
    renderAt(`/pay-runs/${payRun.id}`, { db });

    await choose("Payroll approved", "Blocked…");
    const dialog = await screen.findByRole("dialog", {
      name: "Mark Payroll approved Blocked",
    });
    const save = within(dialog).getByRole("button", { name: "Mark Blocked" });
    expect(save).toBeDisabled();
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Reason" }), {
      target: { value: "Waiting on the client's sign-off" },
    });
    fireEvent.click(save);

    await expectCells("Payroll approved", [
      "Payroll approved",
      "25 Jan 2027",
      "Blocked",
      "",
      "Waiting on the client's sign-off",
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("asks for a reason for Skipped too, and Cancel changes nothing", async () => {
    const payRun = await payRunReceived("Skipped staff");
    renderAt(`/pay-runs/${payRun.id}`, { db });

    await choose("Inputs due", "Skipped…");
    const dialog = await screen.findByRole("dialog", {
      name: "Mark Inputs due Skipped",
    });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Reason" }), {
      target: { value: "Not this month" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect((await track.readPayRun(payRun.id))!.milestones[0]!.state).toBe(
      "pending",
    );

    await choose("Inputs due", "Skipped…");
    const again = await screen.findByRole("dialog", {
      name: "Mark Inputs due Skipped",
    });
    fireEvent.change(within(again).getByRole("textbox", { name: "Reason" }), {
      target: { value: "Not this month" },
    });
    fireEvent.click(
      within(again).getByRole("button", { name: "Mark Skipped" }),
    );
    await waitFor(async () =>
      expect(await cells("Inputs due")).toContain("Not this month"),
    );
  });

  it("refuses a reasonless Blocked posted to the tab, saying why", async () => {
    const payRun = await payRunReceived("Reasonless staff");
    const form = new FormData();
    form.set("milestoneId", payRun.milestones[0]!.id);
    form.set("state", "blocked");
    form.set("reason", " ");

    const answer = await milestonesAction({
      request: new Request(`http://track/pay-runs/${payRun.id}`, {
        method: "post",
        body: form,
      }),
      params: { payRunId: payRun.id },
      context: contextOf({ db }),
    } as never);

    expect(answer).toEqual({ refused: "Give a reason." });
  });

  it("refuses anyone but an Administrator a write, as Not permitted", async () => {
    const payRun = await payRunReceived("Refused staff");
    const form = new FormData();
    form.set("milestoneId", payRun.milestones[0]!.id);
    form.set("state", "completed");

    const answered = milestonesAction({
      request: new Request(`http://track/pay-runs/${payRun.id}`, {
        method: "post",
        body: form,
      }),
      params: { payRunId: payRun.id },
      context: contextOf({ db, grants: ownerGrants }),
    } as never);

    await expect(answered).rejects.toMatchObject({
      init: { status: 403, statusText: "Not permitted" },
    });
    expect((await track.readPayRun(payRun.id))!.milestones[0]!.state).toBe(
      "pending",
    );
  });
});

describe("a Pay run's progress", () => {
  it("heads its page with its status and, once one is, the Overdue badge, flagging the Overdue Milestone", async () => {
    const payRun = await payRunReceived("Overdue staff");
    await track.moveMilestone(payRun.id, payRun.milestones[1]!.id, {
      state: "blocked",
      reason: "Waiting",
    });
    vi.setSystemTime(new Date("2027-01-20T09:00:00.000Z"));
    renderAt(`/pay-runs/${payRun.id}`, { db });

    const header = (
      await screen.findByRole("heading", { level: 2, name: "Overdue staff" })
    ).closest("header")!;
    expect(within(header).getByText("Blocked")).toBeVisible();
    expect(within(header).getByText("Overdue")).toBeVisible();
    expect(within(await row("Inputs due")).getByText("Overdue")).toBeVisible();
    expect(
      within(await row("Payroll approved")).queryByText("Overdue"),
    ).toBeNull();
  });

  it("lists each Pay run with its status, Overdue badge and next open Milestone, Active by default, Historical once Completed", async () => {
    const payRun = await payRunReceived("Listed staff", "2027-06-30");
    await track.moveMilestone(payRun.id, payRun.milestones[0]!.id, {
      state: "completed",
    });
    vi.setSystemTime(new Date("2027-01-26T09:00:00.000Z"));
    renderAt("/pay-runs", { db });

    const view = await screen.findByRole("group", { name: "Pay runs view" });
    expect(
      within(view).getByRole("link", { current: "page" }),
    ).toHaveTextContent("Active");
    const item = (
      await screen.findByText("Listed staff · Listed staff Ltd")
    ).closest("li")!;
    expect(
      [...item.querySelectorAll("[data-field]")].map(
        (field) => field.textContent,
      ),
    ).toEqual([
      "Listed staff · Listed staff Ltd",
      "Regular",
      "30 Jun 2027",
      "In progress",
      "Overdue",
      "Next: Payroll approved, 25 Jan 2027",
    ]);

    for (const milestone of payRun.milestones.slice(1)) {
      await track.moveMilestone(payRun.id, milestone.id, {
        state: "completed",
      });
    }
    fireEvent.click(within(view).getByRole("link", { name: "Historical" }));
    await waitFor(() => expect(location()).toBe("/pay-runs?view=historical"));
    const historical = await screen.findByText(
      "Listed staff · Listed staff Ltd",
    );
    await waitFor(() =>
      expect(
        [...historical.closest("li")!.querySelectorAll("[data-field]")].map(
          (field) => field.textContent,
        ),
      ).toEqual([
        "Listed staff · Listed staff Ltd",
        "Regular",
        "30 Jun 2027",
        "Completed",
      ]),
    );
  });
});

describe("the Changes tab", () => {
  it("shows the Pay run's and its Milestones' Changes, newest first, each Milestone's by its name", async () => {
    const payRun = await payRunReceived("Changes staff");
    await track.moveMilestone(payRun.id, payRun.milestones[0]!.id, {
      state: "skipped",
      reason: "Not needed",
    });
    renderAt(`/pay-runs/${payRun.id}`, { db });

    const tabs = await screen.findByRole("navigation", { name: "Pay run" });
    fireEvent.click(within(tabs).getByRole("link", { name: "Changes" }));

    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    const [latest] = changes;
    expect(latest!.querySelector("header")).toHaveTextContent(
      "EditedInputs dueA User",
    );
    expect(
      [...latest!.querySelectorAll("dt")].map((term) => [
        term.textContent,
        term.nextElementSibling!.textContent,
      ]),
    ).toEqual([
      ["State", "Pending → Skipped"],
      ["Reason", "— → Not needed"],
    ]);
    expect(
      changes
        .slice(1)
        .map((change) => change.querySelector("header")!.textContent),
    ).toEqual(
      expect.arrayContaining([
        "AddedSystem",
        "AddedInputs dueSystem",
        "AddedPayroll approvedSystem",
        "AddedPay dateSystem",
      ]),
    );
    expect(changes).toHaveLength(5);
  });

  it("is not a tab, nor an address, for anyone but an Administrator", async () => {
    const payRun = await payRunReceived("Hidden staff");
    renderAt(`/pay-runs/${payRun.id}/changes`, { db, grants: ownerGrants });

    expect(
      await screen.findByRole("heading", { name: "Pay run not found" }),
    ).toBeVisible();
  });

  it("is not found for a Pay run Track doesn't hold", async () => {
    renderAt(`/pay-runs/${testId("R")}/changes`, { db });

    expect(
      await screen.findByRole("heading", { name: "Pay run not found" }),
    ).toBeVisible();
  });
});
