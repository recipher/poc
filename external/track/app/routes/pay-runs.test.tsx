import { testDb } from "@poc/db/testing";
import { fireEvent, screen, within } from "@testing-library/react";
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
  testId,
} from "../test/events.ts";
import { fieldsOf, linksIn, rowsIn } from "../test/list.ts";
import { location, renderAt } from "../test/render";

const db = await testDb<DB>();

const ownerGrants = { "account:01KH0000000000000000000AC1": ["owner"] };

const account = accountRecord({ name: "Acme Construction" });
const legalEntity = legalEntityRecord({
  legalName: "Acme Payroll Ltd",
  accountId: account.id,
});
const payGroup = payGroupRecord({
  legalEntityId: legalEntity.id,
  name: "Monthly staff",
});
await receive(db, accountEvent("Account added", account));
await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
await receive(db, payGroupEvent("Pay group added", payGroup));
await receive(
  db,
  scheduleEvent(
    scheduleRecord({
      payGroupId: payGroup.id,
      offCycleId: testId("OC"),
      periodFirstDay: null,
      periodLastDay: null,
      payDate: "2027-02-12",
      number: 2,
    }),
  ),
);
await receive(db, scheduleEvent(scheduleRecord({ payGroupId: payGroup.id })));

const regular = (await trackDataOf(db).listPayRuns()).find(
  ({ cycleKind }) => cycleKind === "regular",
)!;

beforeEach(() => {
  // Before the Milestones' planned dates, so none is Overdue.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-04T09:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the Pay runs list", () => {
  it("lists every Pay run to an Administrator, by Pay date, each with its Pay group, Legal Entity, Cycle kind, Pay date and next Milestone", async () => {
    renderAt("/pay-runs?view=active", { db });

    expect((await rowsIn("Pay runs")).map(fieldsOf)).toEqual([
      [
        "Monthly staff",
        "Acme Payroll Ltd",
        "Regular · 29 Jan 2027",
        "Next: Inputs due, 18 Jan",
        "Not started",
      ],
      [
        "Monthly staff",
        "Acme Payroll Ltd",
        "Off-cycle · 12 Feb 2027",
        "Next: Inputs due, 18 Jan",
        "Not started",
      ],
    ]);
    expect(screen.getByText("Choose a Pay run")).toBeVisible();
  });

  it("shows a User who views no Account no Pay runs yet", async () => {
    renderAt("/pay-runs?view=active", { db, grants: ownerGrants });

    expect(await screen.findByText("No Pay runs yet")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Pay runs" })).toBeNull();
  });

  it("opens a Pay run from the list", async () => {
    renderAt("/pay-runs?view=active", { db });

    const [first] = await linksIn("Pay runs");
    fireEvent.click(first!);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Monthly staff" }),
    ).toBeVisible();
    expect(location()).toBe(`/pay-runs/${regular.id}?view=active`);
  });
});

describe("a Pay run's page", () => {
  it("heads it with its Pay group, Legal Entity, Account, Cycle kind, Pay period, Pay date and Schedule version", async () => {
    renderAt(`/pay-runs/${regular.id}`, { db });

    const header = (
      await screen.findByRole("heading", { level: 2, name: "Monthly staff" })
    ).closest("header")!;
    const details = Object.fromEntries(
      within(header)
        .getAllByRole("term")
        .map((term) => [
          term.textContent,
          term.nextElementSibling?.textContent,
        ]),
    );
    expect(details).toEqual({
      "Pay group": "Monthly staff",
      "Legal Entity": "Acme Payroll Ltd",
      Account: "Acme Construction",
      Cycle: "Regular",
      "Pay period": "1 Jan 2027 – 31 Jan 2027",
      "Pay date": "29 Jan 2027",
      "Schedule version": "1",
    });
  });

  it("lists its Milestones in order, on the Milestones tab, with their planned dates and states", async () => {
    renderAt(`/pay-runs/${regular.id}`, { db });

    const tabs = await screen.findByRole("navigation", { name: "Pay run" });
    expect(
      within(tabs).getByRole("link", { current: "page" }),
    ).toHaveTextContent("Milestones");
    const table = await screen.findByRole("table", { name: "Milestones" });
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) =>
          within(row)
            .getAllByRole("cell")
            .map((cell) => cell.textContent),
        ),
    ).toEqual([
      ["Inputs due", "", "18 Jan 2027", "Pending", "", ""],
      ["Payroll approved", "", "25 Jan 2027", "Pending", "", ""],
      ["Pay date", "Acme Payroll Ltd", "29 Jan 2027", "Pending", "", ""],
    ]);
  });

  it("is not found to anyone but an Administrator", async () => {
    renderAt(`/pay-runs/${regular.id}`, { db, grants: ownerGrants });

    expect(
      await screen.findByRole("heading", { name: "Pay run not found" }),
    ).toBeVisible();
    // The list beside it says nothing of the Pay runs they may not see.
    expect(screen.getByText("No Pay runs yet")).toBeVisible();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("is not found for a Pay run Track doesn't hold", async () => {
    renderAt(`/pay-runs/${testId("R")}`, { db });

    expect(
      await screen.findByRole("heading", { name: "Pay run not found" }),
    ).toBeVisible();
  });

  it("refuses with a Retry when FGA doesn't answer, never Not found", async () => {
    renderAt(`/pay-runs/${regular.id}`, { db, unavailable: true });

    expect(
      await screen.findByRole("heading", { name: "Error page" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Pay run not found" }),
    ).toBeNull();
  });
});
