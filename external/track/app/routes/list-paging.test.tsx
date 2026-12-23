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

// The Pay runs and Pay groups lists, 10 to a page: twelve Pay groups, each
// with one Pay run, a month apart, filled through the receiver.

const db = await testDb<DB>();

const account = accountRecord({ name: "Acme Construction" });
const legalEntity = legalEntityRecord({
  legalName: "Acme Payroll Ltd",
  accountId: account.id,
});
await receive(db, accountEvent("Account added", account));
await receive(db, legalEntityEvent("Legal Entity added", legalEntity));

/** "Group 01" to "Group 12", the nth's Pay run paid in month n of 2027. */
const twelve = Array.from({ length: 12 }, (_, index) => {
  const month = String(index + 1).padStart(2, "0");
  return { name: `Group ${month}`, month };
});
for (const { name, month } of twelve) {
  const payGroup = payGroupRecord({ legalEntityId: legalEntity.id, name });
  await receive(db, payGroupEvent("Pay group added", payGroup));
  await receive(
    db,
    scheduleEvent(
      scheduleRecord({
        payGroupId: payGroup.id,
        periodFirstDay: `2027-${month}-01`,
        periodLastDay: `2027-${month}-28`,
        payDate: `2027-${month}-28`,
      }),
    ),
  );
}

/** The names the list `label` shows, in order. */
async function namesIn(label: string) {
  const list = await screen.findByRole("list", { name: label });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.querySelector("[data-field]")?.textContent ?? "");
}

const pager = () => screen.getByRole("navigation", { name: "Pages" });

describe("the Pay runs list, a page at a time", () => {
  it("shows the first 10 Pay runs, with a Pager to the next page", async () => {
    renderAt("/pay-runs", { db });
    const names = await namesIn("Pay runs");
    expect(names).toHaveLength(10);
    expect(names[0]).toContain("Group 01");
    expect(names[9]).toContain("Group 10");
    expect(within(pager()).getByText("Page 1 of 2")).toBeTruthy();
    expect(
      within(pager())
        .getByRole("link", { name: "Next page" })
        .getAttribute("href"),
    ).toBe("/pay-runs?page=2");
  });

  it("shows the page its search asks for", async () => {
    renderAt("/pay-runs?page=2", { db });
    const names = await namesIn("Pay runs");
    expect(names).toHaveLength(2);
    expect(names[0]).toContain("Group 11");
    expect(within(pager()).getByText("Page 2 of 2")).toBeTruthy();
  });

  it("shows the last page for one past the end", async () => {
    renderAt("/pay-runs?page=9", { db });
    expect(await namesIn("Pay runs")).toHaveLength(2);
    expect(within(pager()).getByText("Page 2 of 2")).toBeTruthy();
  });

  it("goes back to the first page when the view changes", async () => {
    renderAt("/pay-runs?page=2", { db });
    await namesIn("Pay runs");
    const views = screen.getByRole("group", { name: "Pay runs view" });
    expect(
      within(views)
        .getByRole("link", { name: "Historical" })
        .getAttribute("href"),
    ).toBe("/pay-runs?view=historical");
  });

  it("keeps the page in each Pay run's link, so the list beside it stays put", async () => {
    renderAt("/pay-runs?page=2", { db });
    const list = await screen.findByRole("list", { name: "Pay runs" });
    const [first] = within(list).getAllByRole("link");
    expect(first?.getAttribute("href")).toMatch(/\?page=2$/);
  });
});

describe("the Pay groups list, a page at a time", () => {
  it("shows the first 10 Pay groups, by name, with a Pager to the next page", async () => {
    renderAt("/pay-groups", { db });
    const names = await namesIn("Pay groups");
    expect(names).toEqual(twelve.slice(0, 10).map(({ name }) => name));
    expect(within(pager()).getByText("Page 1 of 2")).toBeTruthy();
    expect(
      within(pager())
        .getByRole("link", { name: "Next page" })
        .getAttribute("href"),
    ).toBe("/pay-groups?page=2");
  });

  it("shows the page its search asks for, keeping the rest of the search", async () => {
    renderAt("/pay-groups?q=group&page=2", { db });
    expect(await namesIn("Pay groups")).toEqual(["Group 11", "Group 12"]);
    expect(
      within(pager())
        .getByRole("link", { name: "Previous page" })
        .getAttribute("href"),
    ).toBe("/pay-groups?q=group");
  });

  it("shows the last page for one past the end", async () => {
    renderAt("/pay-groups?page=9", { db });
    expect(await namesIn("Pay groups")).toEqual(["Group 11", "Group 12"]);
  });
});
