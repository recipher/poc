import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { screen, within } from "@testing-library/react";
import { expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { filesDataOf, memberGrants, sent, testUser } from "../test/data";
import { renderAt } from "../test/render";
import { testStorage } from "../test/storage";
import { meta } from "./transfer";

const db = await testDb<DB>();
const storage = await testStorage();
const id = await sent(filesDataOf(db, storage), {
  title: "November pay",
  message: "For Oliver alone",
  holding: { "payslip.pdf": "payslip" },
});

it("shows a member the Transfer, being checked", async () => {
  renderAt(`/transfers/${id}`, { db, storage });

  expect(
    await screen.findByRole("heading", { name: "November pay" }),
  ).toBeVisible();
  expect(screen.getByText("Checking")).toBeVisible();
  expect(screen.getByText("We’re checking these files")).toBeVisible();
  expect(screen.getByText("For Oliver alone")).toBeVisible();
  expect(screen.getByText("payslip.pdf")).toBeVisible();
  expect(screen.getByText("Oliver Bennett")).toBeVisible();
});

it("says that it was sent, and by whom", async () => {
  renderAt(`/transfers/${id}`, { db, storage });

  const happened = await screen.findByRole("region", { name: "What happened" });
  expect(within(happened).getByText(`Sent by ${testUser.name}`)).toBeVisible();
});

it("is titled Transfer, never by its own title", async () => {
  renderAt(`/transfers/${id}`, { db, storage });
  await screen.findByRole("heading", { name: "November pay" });

  expect(meta()).toEqual([{ title: "Transfer" }]);
});

it("shows an Administrator in no team that it exists, not its message", async () => {
  renderAt(`/transfers/${id}`, { db, storage, grants: administratorGrants() });

  expect(
    await screen.findByText(/Only members of UK Payroll Team can read/),
  ).toBeVisible();
  expect(screen.queryByText("For Oliver alone")).toBeNull();
});

it("isn't found for a member of another team", async () => {
  renderAt(`/transfers/${id}`, {
    db,
    storage,
    grants: memberGrants("Portugal Payroll Team"),
  });

  expect(await screen.findByRole("heading", { name: "404" })).toBeVisible();
});

it("says so when FGA doesn't answer, rather than Not found", async () => {
  renderAt(`/transfers/${id}`, { db, storage, unavailable: true });

  expect(await screen.findByRole("heading", { name: "503" })).toBeVisible();
});
