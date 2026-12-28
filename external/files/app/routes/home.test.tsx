import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { filesDataOf, memberGrants, sent } from "../test/data";
import { renderAt } from "../test/render";
import { testStorage } from "../test/storage";

// Its stage, as SST links it to every server.
const sst = vi.hoisted(() => ({ Resource: {} as Record<string, unknown> }));
vi.mock("sst", () => sst);

const db = await testDb<DB>();
const storage = await testStorage();

afterEach(() => {
  sst.Resource = {};
});

const warning = "This is a test system. Never send real files.";

it("is headed Files, and says there are no transfers yet", async () => {
  renderAt("/", { db, storage });

  expect(await screen.findByText("No transfers yet.")).toBeVisible();
  expect(
    screen.getByRole("heading", { level: 1, name: "Files" }),
  ).toBeVisible();
});

it("offers Send files to an Operations team member alone", async () => {
  renderAt("/", { db, storage });
  expect(
    await screen.findByRole("link", { name: "Send files" }),
  ).toHaveAttribute("href", "/transfers/new");
});

it("offers an Administrator in no team nothing to send", async () => {
  renderAt("/", { db, storage, grants: administratorGrants() });

  await screen.findByText("No transfers yet.");
  expect(screen.queryByRole("link", { name: "Send files" })).toBeNull();
});

it.each(["dev", "qa", undefined])(
  "warns never to send real files on %s",
  async (stage) => {
    if (stage) sst.Resource = { App: { name: "poc-files", stage } };
    renderAt("/", { db, storage });

    expect(await screen.findByText(warning)).toBeVisible();
  },
);

it("doesn't warn on production", async () => {
  sst.Resource = { App: { name: "poc-files", stage: "production" } };
  renderAt("/", { db, storage });

  await screen.findByText("No transfers yet.");
  expect(screen.queryByText(warning)).toBeNull();
});

it("lists what the User's teams sent, each opening its page", async () => {
  const id = await sent(filesDataOf(db, storage), { title: "November pay" });
  renderAt("/", { db, storage });

  const row = (await screen.findByText("November pay")).closest("tr")!;
  expect(within(row).getByRole("link")).toHaveAttribute(
    "href",
    `/transfers/${id}`,
  );
  expect(within(row).getByText("Checking")).toBeVisible();
  expect(row).toHaveTextContent("To Oliver Bennett");
});

it("lists nothing of another team's", async () => {
  renderAt("/", {
    db,
    storage,
    grants: memberGrants("Portugal Payroll Team"),
  });

  expect(await screen.findByText("No transfers yet.")).toBeVisible();
});
