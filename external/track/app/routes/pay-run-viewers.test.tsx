import { testDb } from "@poc/db/testing";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { trackDataOf } from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
} from "../test/events.ts";
import { contextOf, renderAt } from "../test/render";
import { action as moveAction } from "./pay-run-milestones";

// What an Account's Owner or Payroll manager sees of Track's pages: their
// Accounts' Pay runs, read-only, with no Notes, Changes, reasons or
// Authors. A file of its own, since a file's tests share one database.

const db = await testDb<DB>();
const administrator = trackDataOf(db);

/** An Account with a Legal Entity and a Pay group, and a Pay run of it. */
async function anAccount(name: string) {
  const account = accountRecord({ name });
  const legalEntity = legalEntityRecord({
    legalName: `${name} Ltd`,
    accountId: account.id,
  });
  const payGroup = payGroupRecord({
    legalEntityId: legalEntity.id,
    name: `${name} monthly`,
  });
  await receive(db, accountEvent("Account added", account));
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  await receive(db, payGroupEvent("Pay group added", payGroup));
  const schedule = scheduleRecord({ payGroupId: payGroup.id });
  await receive(db, scheduleEvent(schedule));
  const [payRun] = await administrator.listPayRuns({
    payGroupId: payGroup.id,
  });
  return { account, payGroup, schedule, payRunId: payRun!.id };
}

const acme = await anAccount("Acme");
const cobalt = await anAccount("Cobalt");

// Acme's Pay run: its first Milestone Completed, its second Blocked, a
// Note added, then superseded by version 2.
{
  const [first, second] = (await administrator.readPayRun(acme.payRunId))!
    .milestones;
  await administrator.moveMilestone(acme.payRunId, first!.id, {
    state: "completed",
  });
  await administrator.moveMilestone(acme.payRunId, second!.id, {
    state: "blocked",
    reason: "Waiting on the bank",
  });
  await administrator.addPayRunNote(acme.payRunId, { text: "Called them" });
  await receive(
    db,
    scheduleEvent(
      scheduleRecord({
        payGroupId: acme.payGroup.id,
        number: 2,
        supersededScheduleId: acme.schedule.id,
      }),
    ),
  );
}

/** Grants viewing the Pay runs of `accounts`, as an Owner or Payroll manager. */
const viewing = (...accounts: { account: { id: string } }[]) => ({
  grants: Object.fromEntries(
    accounts.map(({ account }) => [
      `account:${account.id}`,
      ["can_view_legal_entities"],
    ]),
  ),
});

/** The Pay runs the list shows, by their Pay group and Legal Entity. */
async function listed() {
  const list = await screen.findByRole("list", { name: "Pay runs" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.querySelector("[data-field]")?.textContent);
}

beforeEach(() => {
  // The Milestones are planned in January 2027: none is Overdue yet.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-04T09:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("an Account's Owner or Payroll manager", () => {
  it("lists only their Account's Pay runs, with no Account filter for one Account", async () => {
    renderAt("/pay-runs", { db, ...viewing(acme) });

    expect(await listed()).toEqual(["Acme monthly · Acme Ltd"]);
    expect(
      screen.getByRole("combobox", { name: "Legal entity" }),
    ).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Account" })).toBeNull();
  });

  it("filters by Account when they see more than one", async () => {
    renderAt("/pay-runs", { db, ...viewing(acme, cobalt) });

    expect(await listed()).toEqual([
      "Acme monthly · Acme Ltd",
      "Cobalt monthly · Cobalt Ltd",
    ]);
    expect(screen.getByRole("combobox", { name: "Account" })).toBeVisible();
  });

  it("sees a Pay run's Milestones read-only, with no reason or Author, and no Notes or Changes tab", async () => {
    renderAt(`/pay-runs/${acme.payRunId}`, { db, ...viewing(acme) });

    const tabs = await screen.findByRole("navigation", { name: "Pay run" });
    expect(
      within(tabs)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Milestones", "Versions"]);
    const table = await screen.findByRole("table", { name: "Milestones" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Milestone", "Planned", "State", "Completed"]);
    expect(within(table).queryByRole("button")).toBeNull();
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[2]!.textContent),
    ).toEqual(["Completed", "Blocked", "Pending"]);
    expect(screen.queryByText("Waiting on the bank")).toBeNull();
    expect(screen.queryByText(/by A User/)).toBeNull();
  });

  it("finds the Notes tab's address Not found", async () => {
    renderAt(`/pay-runs/${acme.payRunId}/notes`, { db, ...viewing(acme) });
    expect(await screen.findByText("Pay run not found")).toBeVisible();
    expect(screen.queryByText("Called them")).toBeNull();
  });

  it("finds the Changes tab's address Not found", async () => {
    renderAt(`/pay-runs/${acme.payRunId}/changes`, { db, ...viewing(acme) });
    expect(await screen.findByText("Pay run not found")).toBeVisible();
  });

  it("reads a Superseded version with no reason", async () => {
    renderAt(`/pay-runs/${acme.payRunId}/versions/1`, {
      db,
      ...viewing(acme),
    });

    const table = await screen.findByRole("table", {
      name: "Milestones of version 1",
    });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Milestone", "Planned", "State", "Completed"]);
    expect(screen.queryByText("Waiting on the bank")).toBeNull();
  });

  it("finds another Account's Pay run Not found", async () => {
    renderAt(`/pay-runs/${cobalt.payRunId}`, { db, ...viewing(acme) });

    expect(await screen.findByText("Pay run not found")).toBeVisible();
  });

  it("is Not permitted to move a Milestone, by a direct post too", async () => {
    const [milestone] = (await administrator.readPayRun(cobalt.payRunId))!
      .milestones;

    await expect(
      moveAction({
        request: new Request(`http://track.test/pay-runs/${cobalt.payRunId}`, {
          method: "POST",
          body: new URLSearchParams({
            milestoneId: milestone!.id,
            state: "completed",
          }),
        }),
        params: { payRunId: cobalt.payRunId },
        context: contextOf({ db, ...viewing(cobalt) }),
      } as never),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect(
      (await administrator.readPayRun(cobalt.payRunId))!.milestones[0]!.state,
    ).toBe("pending");
  });

  it("sees their Pay groups alone", async () => {
    renderAt("/pay-groups", { db, ...viewing(cobalt) });

    const list = await screen.findByRole("list", { name: "Pay groups" });
    await waitFor(() =>
      expect(within(list).getAllByRole("listitem")).toHaveLength(1),
    );
    expect(within(list).getByText("Cobalt monthly")).toBeVisible();
  });
});

describe("a User past the gate with no Account", () => {
  it("sees no pay runs to track yet, and no Pay groups", async () => {
    renderAt("/pay-runs", { db, grants: {} });
    expect(await screen.findByText("No pay runs to track yet.")).toBeVisible();
    expect(screen.queryByText("Acme monthly")).toBeNull();
  });

  it("sees no Pay groups", async () => {
    renderAt("/pay-groups", { db, grants: {} });
    expect(await screen.findByText("No pay runs to track yet.")).toBeVisible();
  });
});

describe("when FGA doesn't answer", () => {
  it("refuses the list with a Retry, never an empty one", async () => {
    renderAt("/pay-runs", { db, ...viewing(acme), unavailable: true });

    expect(
      await screen.findByRole("heading", { name: "Error page" }),
    ).toBeVisible();
    expect(screen.queryByText("No pay runs to track yet.")).toBeNull();
  });
});
