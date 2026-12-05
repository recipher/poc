// @vitest-environment node
import { grantAppRole, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

const newWorker = {
  id: "01KH00000000000000000000AA",
  name: "Mia Novak",
  role: "Painter",
  status: "Active" as const,
  location: "York",
  email: "mia.novak@example.com",
  startDate: "2026-02-02",
  createdBy: SYSTEM,
  updatedBy: SYSTEM,
};

describe("worker_app", () => {
  it("can read workers, after the role step runs again", async () => {
    await grantAppRole(owner, "worker", "worker_app");

    const alice = await app
      .selectFrom("workers")
      .select("name")
      .where("email", "=", "alice.chen@example.com")
      .executeTakeFirst();
    expect(alice).toEqual({ name: "Alice Chen" });
  });

  it("can't insert, update or delete workers, or create tables", async () => {
    await expect(
      app.insertInto("workers").values(newWorker).execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(
      app.updateTable("workers").set({ name: "Nobody" }).execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(app.deleteFrom("workers").execute()).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
  });
});
