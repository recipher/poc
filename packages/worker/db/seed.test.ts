// @vitest-environment node
import { runSeed, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { seed } from "./seed.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const seededAt = new Date("2026-01-01T00:00:00Z");

const alice = {
  id: "01KE5Q8600QHD3G5NVDNREMKPT",
  name: "Alice Chen",
  role: "Site supervisor",
  status: "Active",
  location: "London",
  email: "alice.chen@example.com",
  startDate: "2021-03-15",
  createdAt: seededAt,
  createdBy: SYSTEM,
  updatedAt: seededAt,
  updatedBy: SYSTEM,
};

const everyone = () =>
  owner.selectFrom("workers").selectAll().orderBy("id").execute();

describe("Worker's seed", () => {
  it("holds today's Workers, authored by System at 2026-01-01", async () => {
    const workers = await everyone();

    expect(workers).toHaveLength(12);
    expect(workers[0]).toEqual(alice);
    expect(workers.at(-1)).toMatchObject({
      id: "01KGTPBX000HKZ0MSA7EGMGBZ3",
      name: "Liam O'Brien",
    });
    for (const worker of workers) {
      expect(worker).toMatchObject({
        createdAt: seededAt,
        createdBy: SYSTEM,
        updatedAt: seededAt,
        updatedBy: SYSTEM,
      });
    }
  });

  it("changes nothing when run again", async () => {
    const before = await everyone();

    await runSeed(owner, seed);

    expect(await everyone()).toEqual(before);
  });

  it("puts a changed seeded row back to the seed's values", async () => {
    await owner
      .updateTable("workers")
      .set({
        name: "Alice Smith",
        status: "Inactive",
        updatedAt: new Date(),
        updatedBy: { id: "auth0|1", name: "Bob", email: "bob@example.com" },
      })
      .where("id", "=", alice.id)
      .execute();

    await runSeed(owner, seed);

    expect(
      await owner
        .selectFrom("workers")
        .selectAll()
        .where("id", "=", alice.id)
        .executeTakeFirst(),
    ).toEqual(alice);
  });
});
