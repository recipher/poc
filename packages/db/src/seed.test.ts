import { describe, expect, it } from "vitest";

import type { FixtureDatabase } from "../test/fixture.ts";
import { runSeed } from "./seed.ts";
import { testDb } from "./testing/index.ts";

const owner = await testDb<FixtureDatabase>({ owner: true });

describe("runSeed", () => {
  it("applies a seed whole or not at all", async () => {
    await expect(
      runSeed(owner, async (db) => {
        await db.deleteFrom("things").execute();
        throw new Error("Broken seed");
      }),
    ).rejects.toThrow("Broken seed");

    expect(
      await owner.selectFrom("things").select("id").orderBy("id").execute(),
    ).toEqual([{ id: "1" }, { id: "2" }]);
  });
});
