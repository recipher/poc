import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const account = {
  id: "01KH00000000000000000000AA",
  name: "Juniper Builds",
  owner: "Ada Byrne",
  plan: "Team" as const,
  status: "Active" as const,
  customerSince: "2026-02-02",
  seats: 5,
  createdBy: SYSTEM,
  updatedBy: SYSTEM,
};

const insert = (changes: object) =>
  owner
    .insertInto("accounts")
    .values({ ...account, ...changes })
    .execute();

describe("accounts", () => {
  it("accepts a valid Account, stamping when it was made", async () => {
    await insert({});

    const juniper = await owner
      .selectFrom("accounts")
      .select(["customerSince", "createdAt", "updatedAt"])
      .where("id", "=", account.id)
      .executeTakeFirstOrThrow();
    expect(juniper.customerSince).toBe("2026-02-02");
    expect(juniper.createdAt).toBeInstanceOf(Date);
    expect(juniper.updatedAt).toBeInstanceOf(Date);
  });

  it("rejects an id that isn't a ULID", async () => {
    await expect(insert({ id: "a1" })).rejects.toThrow(/check constraint/);
  });

  it("rejects an unknown plan or status", async () => {
    await expect(
      insert({ id: "01KH00000000000000000000AB", plan: "Gold" }),
    ).rejects.toThrow(/check constraint/);
    await expect(
      insert({ id: "01KH00000000000000000000AC", status: "Paused" }),
    ).rejects.toThrow(/check constraint/);
  });

  it("rejects negative seats", async () => {
    await expect(
      insert({ id: "01KH00000000000000000000AD", seats: -1 }),
    ).rejects.toThrow(/check constraint/);
  });

  it("rejects an Author without an id, name and email", async () => {
    await expect(
      insert({
        id: "01KH00000000000000000000AE",
        createdBy: { id: "system", name: "System" },
      }),
    ).rejects.toThrow(/check constraint/);
    await expect(
      insert({
        id: "01KH00000000000000000000AF",
        updatedBy: { id: 1, name: "System", email: "" },
      }),
    ).rejects.toThrow(/check constraint/);
  });
});
