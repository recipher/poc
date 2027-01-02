import { testDb } from "@poc/db/testing";
import { screen } from "@testing-library/react";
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
import { openFilters } from "../test/list.ts";
import { renderAt } from "../test/render";

// The Pay runs list of a User who sees only one Account's Pay runs: a
// file of its own, since a file's tests share one database.

const db = await testDb<DB>();
const account = accountRecord({ name: "Solo Ltd" });
const legalEntity = legalEntityRecord({
  legalName: "Solo Payroll Ltd",
  accountId: account.id,
});
const payGroup = payGroupRecord({
  legalEntityId: legalEntity.id,
  name: "Solo monthly",
});
await receive(db, accountEvent("Account added", account));
await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
await receive(db, payGroupEvent("Pay group added", payGroup));
await receive(db, scheduleEvent(scheduleRecord({ payGroupId: payGroup.id })));

describe("the Pay runs list's filters", () => {
  it("offer no Account filter to a User who sees only one Account", async () => {
    renderAt(`/pay-runs?view=active`, { db });

    await openFilters();
    expect(
      await screen.findByRole("combobox", { name: "Legal Entity" }),
    ).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Account" })).toBeNull();
  });
});
