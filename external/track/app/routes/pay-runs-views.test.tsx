import { testDb } from "@poc/db/testing";
import { fakeAsker } from "@poc/fga/testing";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { trackDataOf } from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  operationsTeamEvent,
  operationsTeamRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
} from "../test/events.ts";
import { memberOf, viewerOf } from "../test/payroll-teams.ts";
import { removeFilter, titlesIn } from "../test/list.ts";
import { location, renderAt } from "../test/render";

const db = await testDb<DB>();
const administrator = trackDataOf(db);

const team = operationsTeamRecord({ name: "North" });
await receive(db, operationsTeamEvent("Operations team added", team));

/** An Account with one Pay run, current on the day these tests run. */
async function anAccountPaying(name: string) {
  const account = accountRecord({ name });
  const legalEntity = legalEntityRecord({
    legalName: `${name} Ltd`,
    accountId: account.id,
    operationsTeamId: team.id,
  });
  const payGroup = payGroupRecord({
    legalEntityId: legalEntity.id,
    name: `${name} staff`,
  });
  const schedule = scheduleRecord({ payGroupId: payGroup.id });
  await receive(db, accountEvent("Account added", account));
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  await receive(db, payGroupEvent("Pay group added", payGroup));
  await receive(db, scheduleEvent(schedule));
  return {
    accountId: account.id,
    legalEntityId: legalEntity.id,
    payGroupId: payGroup.id,
    payRunId: (await administrator.findScheduledPayRun(schedule.id))!,
  };
}

const acme = await anAccountPaying("Acme");
const past = await anAccountPaying("Past");
for (const { id } of (await administrator.readPayRun(past.payRunId))!
  .milestones) {
  await administrator.moveMilestone(past.payRunId, id, { state: "completed" });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-04T09:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

const current = async (group: string) =>
  within(await screen.findByRole("group", { name: group })).getByRole("link", {
    current: "page",
  }).textContent;
const layout = () => current("Show Pay runs as");
const listView = () => current("Pay runs view");

const switchTo = async (group: string, view: string) => {
  await screen.findByRole("group", { name: group });
  // Found again, as another layout may have taken its place since.
  fireEvent.click(
    within(screen.getByRole("group", { name: group })).getByRole("link", {
      name: view,
    }),
  );
};

describe("which view of Pay runs an address opens", () => {
  it.each([
    ["an Administrator", undefined],
    ["a Payroll team member", memberOf(team.id)],
    ["an Account's User", viewerOf(acme.accountId)],
  ])("is Progress for %s, at Track's root too", async (_, grants) => {
    renderAt("/pay-runs", { db, grants });
    expect(await layout()).toBe("Progress");
    cleanup();

    renderAt("/", { db, grants });
    expect(await layout()).toBe("Progress");
    expect(location()).toBe("/pay-runs");
  });

  it.each([
    ["a search", "q=acme"],
    ["an Account, as Home links it", `account=${acme.accountId}`],
    ["a Payroll team", `operations-team=${team.id}`],
    ["the Account as a Party", "account-party=yes"],
    ["a page", "progress-page=2"],
    ["a filter with no such value", "status=late"],
  ])("is Progress with only %s", async (_, query) => {
    renderAt(`/pay-runs?${query}`, { db });

    expect(await layout()).toBe("Progress");
  });

  it.each([
    ["active", "Active"],
    ["historical", "Historical"],
    ["all", undefined],
  ])("is the List with its %s view", async (view, shown) => {
    renderAt(`/pay-runs?view=${view}`, { db });

    expect(await layout()).toBe("List");
    if (shown) expect(await listView()).toBe(shown);
  });

  it.each([
    ["a Legal Entity", `legal-entity=${acme.legalEntityId}`],
    ["a Pay group", `pay-group=${acme.payGroupId}`],
    ["a Payroll provider", "payroll-provider=any"],
    ["a Cycle kind", "cycle=regular"],
    ["a Pay run status", "status=not-started"],
    ["Blocked, as Home links it", "status=blocked"],
    ["Overdue, as Home links it", "overdue=yes"],
    [
      "Overdue for an Account, as Home links it",
      `overdue=yes&account=${acme.accountId}`,
    ],
    ["a first Pay date", "from=2027-01-01"],
    ["a last Pay date", "to=2027-12-31"],
  ])("is the List, on Active, with %s", async (_, query) => {
    renderAt(`/pay-runs?${query}`, { db });

    expect(await layout()).toBe("List");
    expect(await listView()).toBe("Active");
  });
});

describe("staying on a view of Pay runs", () => {
  it("says so in the List's own Active link", async () => {
    renderAt("/pay-runs?view=historical", { db });

    await switchTo("Pay runs view", "Active");

    await waitFor(() => expect(location()).toBe("/pay-runs?view=active"));
    expect(await layout()).toBe("List");
  });

  it("keeps the List when its last filter of its own is taken off", async () => {
    renderAt("/pay-runs?overdue=yes", { db });

    await screen.findByText("No Pay runs match");
    removeFilter("Overdue");

    await waitFor(async () =>
      expect(await titlesIn("Pay runs")).toContain("Acme staff"),
    );
    expect(await layout()).toBe("List");
    expect(location()).toBe("/pay-runs?view=active");
  });

  it("keeps the List when its filters are cleared", async () => {
    renderAt("/pay-runs?status=blocked", { db });

    await screen.findByText("No Pay runs match");
    fireEvent.click(
      screen.getAllByRole("button", { name: "Clear filters" })[0]!,
    );

    await waitFor(async () =>
      expect(await titlesIn("Pay runs")).toContain("Acme staff"),
    );
    expect(await layout()).toBe("List");
  });

  it("leaves the List's own filters behind on switching to Progress", async () => {
    renderAt("/pay-runs?view=active&q=acme&status=not-started", { db });

    await switchTo("Show Pay runs as", "Progress");

    await waitFor(() => expect(location()).toBe("/pay-runs?q=acme"));
    expect(await layout()).toBe("Progress");
  });

  it.each(["view=active", "overdue=yes&view=all", "status=not-started"])(
    "comes back from a Pay run to the List it was opened from, at ?%s",
    async (query) => {
      renderAt(`/pay-runs/${acme.payRunId}?${query}`, { db });

      fireEvent.click(
        await screen.findByRole("link", { name: "Back to Pay runs" }),
      );

      await waitFor(() => expect(location()).toBe(`/pay-runs?${query}`));
      expect(await layout()).toBe("List");
    },
  );
});

describe("a User whose Pay runs are all historical", () => {
  const grants = viewerOf(past.accountId);

  it("can go between the List's empty Active view, Progress and Historical", async () => {
    vi.setSystemTime(new Date("2027-06-01T09:00:00.000Z"));
    renderAt("/pay-runs", { db, grants });

    expect(await screen.findByText("No Pay runs to track now")).toBeVisible();
    await switchTo("Show Pay runs as", "List");
    expect(await listView()).toBe("Active");
    expect(await screen.findByText("No Pay runs to track now")).toBeVisible();
    await switchTo("Show Pay runs as", "Progress");
    // The List says the same, and stays until Progress has loaded.
    await waitFor(() => expect(location()).toBe("/pay-runs"));
    expect(await screen.findByText("No Pay runs to track now")).toBeVisible();
    await switchTo("Show Pay runs as", "List");
    await switchTo("Pay runs view", "Historical");
    expect(await titlesIn("Pay runs")).toEqual(["Past staff"]);
  });

  it("stays on the List when they press it while Progress loads", async () => {
    vi.setSystemTime(new Date("2027-06-01T09:00:00.000Z"));
    const asker = fakeAsker(grants);
    renderAt("/pay-runs?view=active", { db, asker });
    expect(await listView()).toBe("Active");

    let answer!: () => void;
    const progress = new Promise<void>((resolve) => (answer = resolve));
    const check = vi
      .spyOn(asker, "check")
      .mockImplementationOnce(() => progress.then(() => false));
    await switchTo("Show Pay runs as", "Progress");
    await waitFor(() => expect(check).toHaveBeenCalledOnce());
    expect(await layout()).toBe("Progress");
    expect(location()).toBe("/pay-runs?view=active");

    await switchTo("Show Pay runs as", "List");
    await waitFor(async () => expect(await layout()).toBe("List"));
    // Progress's answer, now that nobody waits for it.
    await act(async () => {
      answer();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    expect(location()).toBe("/pay-runs?view=active");
    expect(await layout()).toBe("List");
    await switchTo("Pay runs view", "Historical");
    expect(await titlesIn("Pay runs")).toEqual(["Past staff"]);
  });
});

it("shows a User with no Pay runs only that, on the List too", async () => {
  renderAt("/pay-runs?view=active", { db, grants: {} });

  expect(await screen.findByText("No Pay runs yet")).toBeVisible();
  expect(screen.queryByRole("group")).toBeNull();
  expect(screen.queryByRole("searchbox")).toBeNull();
});
