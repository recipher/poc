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
import { location, renderAt } from "../test/render";

// The Pay runs list's filters, kept in its address, and what it says when
// they match nothing.

/** An Account's Legal Entity's Pay group, in `db`'s Copies: its Pay group. */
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

/** The names the Pay runs list lists, in order. */
async function listedNames() {
  const list = await screen.findByRole("list", { name: "Pay runs" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.querySelector("[data-field]")?.textContent);
}

/** Picks `option` from the list's `filter` dropdown. */
async function pick(filter: string, option: string) {
  fireEvent.keyDown(await screen.findByRole("combobox", { name: filter }), {
    key: "Enter",
  });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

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
      expect(await listedNames()).toEqual(["Bolt staff · Bolt GmbH"]),
    );
    expect(
      screen.getByRole("searchbox", { name: "Search pay runs" }),
    ).toHaveValue("bolt");
    expect(screen.getByRole("combobox", { name: "Cycle" })).toHaveTextContent(
      "Off-cycle",
    );
  });

  it("keep a filter picked in the address, with the view, and in a Pay run opened from the list", async () => {
    renderAt(`/pay-runs?view=active`, { db });

    await pick("Operations team", "UK Payroll");

    await waitFor(() =>
      expect(location()).toBe(
        `/pay-runs?view=active&operations-team=${team.id}`,
      ),
    );
    await waitFor(async () =>
      expect(await listedNames()).toEqual(["Acme monthly · Acme Payroll Ltd"]),
    );

    const list = await screen.findByRole("list", { name: "Pay runs" });
    fireEvent.click(within(list).getByRole("link"));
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
      expect(await listedNames()).toEqual(["Bolt staff · Bolt GmbH"]),
    );
    expect(
      screen.getByRole("checkbox", { name: "Overdue only" }),
    ).toBeChecked();

    fireEvent.click(screen.getByRole("checkbox", { name: "Overdue only" }));
    await waitFor(() =>
      expect(location()).toBe(`/pay-runs?from=2027-02-01&to=2027-02-28`),
    );
  });

  it("offer an Account filter to a User who sees more than one Account", async () => {
    renderAt(`/pay-runs`, { db });

    await pick("Account", "Bolt Logistics");

    await waitFor(async () =>
      expect(await listedNames()).toEqual(["Bolt staff · Bolt GmbH"]),
    );
  });
});

describe("the Pay runs list's empty states", () => {
  it("says No pay runs match when the filters match nothing, with a link that clears them", async () => {
    renderAt(`/pay-runs?view=historical&q=nothing-like-it`, { db });

    expect(await screen.findByText("No pay runs match.")).toBeVisible();
    expect(screen.queryByText("No historical pay runs yet.")).toBeNull();
    expect(screen.queryAllByRole("listitem")).toEqual([]);

    fireEvent.click(screen.getByRole("link", { name: "Clear filters" }));

    await waitFor(() => expect(location()).toBe("/pay-runs?view=historical"));
    expect(
      await screen.findByText("No historical pay runs yet."),
    ).toBeVisible();
  });

  it("says no pay runs to track yet, with no filters, when there's nothing to track, however filtered", async () => {
    renderAt(`/pay-runs?q=bolt&view=historical`);

    expect(await screen.findByText("No pay runs to track yet.")).toBeVisible();
    expect(
      screen.queryByRole("searchbox", { name: "Search pay runs" }),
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
    renderAt(`/pay-runs?q=calder`, { db });

    const list = await screen.findByRole("list", { name: "Pay runs" });
    expect(within(list).getByRole("listitem")).toHaveTextContent("Archived");
  });

  it("badge no Pay run Archived while its parents aren't", async () => {
    renderAt(`/pay-runs?q=bolt`, { db });

    const list = await screen.findByRole("list", { name: "Pay runs" });
    expect(within(list).getByRole("listitem")).not.toHaveTextContent(
      "Archived",
    );
  });
});
