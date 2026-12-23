import { testDb } from "@poc/db/testing";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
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
import { renderAt } from "../test/render";

// A Pay group with twelve Pay runs, a month apart: its page lists them all,
// and each opens on the page of the list beside it that holds it.

const db = await testDb<DB>();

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
for (let month = 1; month <= 12; month++) {
  const mm = String(month).padStart(2, "0");
  await receive(
    db,
    scheduleEvent(
      scheduleRecord({
        payGroupId: payGroup.id,
        periodFirstDay: `2027-${mm}-01`,
        periodLastDay: `2027-${mm}-28`,
        payDate: `2027-${mm}-28`,
      }),
    ),
  );
}

describe("a Pay group's page of more Pay runs than a page holds", () => {
  it("lists them all, and opens each on the page of the list beside it that holds it", async () => {
    renderAt(`/pay-groups/${payGroup.id}`, { db });
    const list = await screen.findByRole("list", {
      name: "Pay runs of Monthly staff",
    });
    const links = within(list).getAllByRole("link");
    expect(links).toHaveLength(12);
    expect(links[9]?.getAttribute("href")).not.toContain("page=");
    expect(links[10]?.getAttribute("href")).toMatch(/&page=2$/);
  });

  it("shows the Pay run opened from it in the list beside it, on its page", async () => {
    renderAt(`/pay-groups/${payGroup.id}`, { db });
    const list = await screen.findByRole("list", {
      name: "Pay runs of Monthly staff",
    });
    const href = within(list).getAllByRole("link")[11]?.getAttribute("href");
    expect(href).toBeDefined();
    renderAt(href ?? "", { db });
    const beside = await screen.findByRole("list", { name: "Pay runs" });
    const current = within(beside)
      .getAllByRole("link")
      .find((link) => link.getAttribute("aria-current") === "page");
    expect(current?.textContent).toContain("28 Dec 2027");
  });
});
