import { testDb } from "@poc/db/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Kysely } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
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
  testId,
} from "../test/events.ts";
import {
  chips,
  linksIn,
  openFilters,
  pick,
  removeFilter,
  rowsIn,
  titlesIn,
} from "../test/list.ts";
import { goBack, location, renderAt } from "../test/render";

async function payGroupOf(
  db: Kysely<DB>,
  names: { account: string; legalEntity: string; payGroup: string },
  operationsTeamId?: string,
) {
  const account = accountRecord({ name: names.account });
  const legalEntity = legalEntityRecord({
    legalName: names.legalEntity,
    accountId: account.id,
    operationsTeamId,
  });
  const payGroup = payGroupRecord({
    legalEntityId: legalEntity.id,
    name: names.payGroup,
  });
  await receive(db, accountEvent("Account added", account));
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  await receive(db, payGroupEvent("Pay group added", payGroup));
  return payGroup;
}

const db = await testDb<DB>();
const team = operationsTeamRecord({ name: "UK Payroll" });
await receive(db, operationsTeamEvent("Operations team added", team));
const acme = await payGroupOf(
  db,
  {
    account: "Acme Construction",
    legalEntity: "Acme Payroll Ltd",
    payGroup: "Acme monthly",
  },
  team.id,
);
const bolt = await payGroupOf(db, {
  account: "Bolt Logistics",
  legalEntity: "Bolt GmbH",
  payGroup: "Bolt staff",
});
await receive(db, scheduleEvent(scheduleRecord({ payGroupId: acme.id })));
await receive(
  db,
  scheduleEvent(
    scheduleRecord({
      payGroupId: bolt.id,
      offCycleId: testId("OC"),
      periodFirstDay: null,
      periodLastDay: null,
      payDate: "2027-02-12",
    }),
  ),
);

const listedNames = () => titlesIn("Pay runs");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-04T09:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the Pay runs list's filters", () => {
  it("narrow it as its address says, so a reload or a shared link shows the same", async () => {
    renderAt(`/pay-runs?q=bolt&cycle=off-cycle`, { db });

    await waitFor(async () =>
      expect(await listedNames()).toEqual(["Bolt staff"]),
    );
    expect(
      screen.getByRole("searchbox", { name: "Search Pay runs" }),
    ).toHaveValue("bolt");
    expect(chips()).toEqual(["Off-cycle"]);
  });

  it("keep a filter picked in the address, with the view, and in a Pay run opened from the list", async () => {
    renderAt(`/pay-runs?view=active`, { db });

    await pick("Payroll team", "UK Payroll");

    await waitFor(() =>
      expect(location()).toBe(
        `/pay-runs?view=active&operations-team=${team.id}`,
      ),
    );
    await waitFor(async () =>
      expect(await listedNames()).toEqual(["Acme monthly"]),
    );

    const [only] = await linksIn("Pay runs");
    fireEvent.click(only!);
    await waitFor(() =>
      expect(location()).toMatch(
        new RegExp(`^/pay-runs/\\w+\\?view=active&operations-team=${team.id}$`),
      ),
    );
  });

  it("keep Overdue only and the Pay dates in the address", async () => {
    vi.setSystemTime(new Date("2027-01-20T09:00:00.000Z"));
    renderAt(`/pay-runs?overdue=yes&from=2027-02-01&to=2027-02-28`, { db });

    await waitFor(async () =>
      expect(await listedNames()).toEqual(["Bolt staff"]),
    );
    expect(chips()).toEqual(["Pay date 1–28 Feb 2027", "Overdue"]);
    await openFilters();
    expect(screen.getByRole("switch", { name: "Overdue" })).toBeChecked();

    removeFilter("Overdue");
    await waitFor(() =>
      expect(location()).toBe(
        `/pay-runs?from=2027-02-01&to=2027-02-28&view=active`,
      ),
    );
  });

  it("offer an Account filter to a User who sees more than one Account", async () => {
    renderAt(`/pay-runs?view=active`, { db });

    await pick("Account", "Bolt Logistics");

    await waitFor(async () =>
      expect(await listedNames()).toEqual(["Bolt staff"]),
    );
  });
});

describe("a change to the Pay runs list's filters", () => {
  it("writes Overdue so that the List reads it back", async () => {
    vi.setSystemTime(new Date("2027-01-20T09:00:00.000Z"));
    renderAt("/pay-runs?view=active&q=acme", { db });
    await listedNames();

    await openFilters();
    fireEvent.click(screen.getByRole("switch", { name: "Overdue" }));

    await waitFor(() =>
      expect(location()).toBe("/pay-runs?view=active&q=acme&overdue"),
    );
    expect(chips()).toEqual(["Overdue"]);
    expect(await listedNames()).toEqual(["Acme monthly"]);
  });

  it("replaces the history entry, so that going back leaves the list", async () => {
    renderAt("/pay-groups", { db });
    fireEvent.click(
      within(
        await screen.findByRole("navigation", { name: "Sections" }),
      ).getByRole("link", { name: "Pay runs" }),
    );
    await screen.findByRole("group", { name: "Show Pay runs as" });
    await pick("Account", "Bolt Logistics");
    await waitFor(() => expect(location()).toMatch(/^\/pay-runs\?account=/));

    goBack();

    await waitFor(() => expect(location()).toBe("/pay-groups"));
  });

  it("names an Account the User has no choice of, from another App's link", async () => {
    renderAt("/pay-runs?view=active&account=unknown", { db });

    expect(await screen.findByText("No Pay runs match")).toBeVisible();
    expect(screen.getByText("Filters in use: Unknown Account.")).toBeVisible();
  });
});

describe("a Pay runs list kept to a Pay group", () => {
  it("stays so as its filters are cleared, on its first page", async () => {
    renderAt(`/pay-runs?pay-group=${acme.id}&view=all&page=3&status=blocked`, {
      db,
    });
    await screen.findByText("No Pay runs match");

    removeFilter("Blocked");

    await waitFor(() =>
      expect(location()).toBe(`/pay-runs?pay-group=${acme.id}&view=all`),
    );
    expect(await listedNames()).toEqual(["Acme monthly"]);
  });
});

describe("the Pay runs list's empty states", () => {
  it("names the search that matches nothing, and clears it on the same view", async () => {
    renderAt(`/pay-runs?view=historical&q=nothing-like-it`, { db });

    expect(await screen.findByText("No Pay runs match")).toBeVisible();
    expect(
      screen.getByText("You searched for “nothing-like-it”."),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

    await waitFor(() => expect(location()).toBe("/pay-runs?view=historical"));
    expect(await screen.findByText("No historical Pay runs yet")).toBeVisible();
  });

  it("says No Pay runs yet, with no filters, when the User may see none, however filtered", async () => {
    renderAt(`/pay-runs?q=bolt&view=historical`);

    expect(await screen.findByText("No Pay runs yet")).toBeVisible();
    expect(
      screen.queryByRole("searchbox", { name: "Search Pay runs" }),
    ).toBeNull();
  });
});

describe("the Pay runs list's rows", () => {
  it("badge a Pay run Archived under an Archived parent", async () => {
    const archived = await payGroupOf(db, {
      account: "Calder Ltd",
      legalEntity: "Calder Payroll Ltd",
      payGroup: "Calder weekly",
    });
    await receive(
      db,
      scheduleEvent(scheduleRecord({ payGroupId: archived.id })),
    );
    await receive(
      db,
      payGroupEvent("Pay group archived", {
        ...archived,
        archived: true,
        version: 2,
      }),
    );
    renderAt(`/pay-runs?view=active&q=calder`, { db });

    const rows = await rowsIn("Pay runs");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("Archived");
  });

  it("badge no Pay run Archived while its parents aren't", async () => {
    renderAt(`/pay-runs?view=active&q=bolt`, { db });

    const rows = await rowsIn("Pay runs");
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toHaveTextContent("Archived");
  });
});
