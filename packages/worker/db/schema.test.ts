// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const worker = {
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

const insert = (changes: object) =>
  owner
    .insertInto("workers")
    .values({ ...worker, ...changes })
    .execute();

describe("workers", () => {
  it("accepts a valid Worker, stamping when it was made", async () => {
    await insert({});

    const mia = await owner
      .selectFrom("workers")
      .select(["createdAt", "updatedAt"])
      .where("id", "=", worker.id)
      .executeTakeFirstOrThrow();
    expect(mia.createdAt).toBeInstanceOf(Date);
    expect(mia.updatedAt).toBeInstanceOf(Date);
  });

  it("rejects an id that isn't a ULID", async () => {
    await expect(insert({ id: "w1" })).rejects.toThrow(/check constraint/);
  });

  it("rejects an unknown status", async () => {
    await expect(
      insert({ id: "01KH00000000000000000000AB", status: "Retired" }),
    ).rejects.toThrow(/check constraint/);
  });

  it("rejects an email another Worker has, in any case", async () => {
    await expect(
      insert({
        id: "01KH00000000000000000000AC",
        email: "ALICE.CHEN@example.com",
      }),
    ).rejects.toThrow(/duplicate key/);
  });

  it("rejects an Author without an id, name and email", async () => {
    await expect(
      insert({
        id: "01KH00000000000000000000AD",
        email: "a@example.com",
        createdBy: { id: "system", name: "System" },
      }),
    ).rejects.toThrow(/check constraint/);
    await expect(
      insert({
        id: "01KH00000000000000000000AE",
        email: "b@example.com",
        updatedBy: { id: 1, name: "System", email: "" },
      }),
    ).rejects.toThrow(/check constraint/);
  });
});
