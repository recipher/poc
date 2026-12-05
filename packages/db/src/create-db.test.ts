import { describe, expect, it } from "vitest";

import { createDb } from "./create-db.ts";
import { appConnection } from "./local/constants.ts";
import { testDb } from "./testing/index.ts";
import type { FixtureDatabase } from "../test/fixture.ts";

const db = await testDb<FixtureDatabase>();

describe("createDb", () => {
  it("returns date columns as YYYY-MM-DD strings and timestamptz as Date", async () => {
    const thing = await db
      .selectFrom("things")
      .select(["madeOn", "madeAt"])
      .where("name", "=", "Spanner")
      .executeTakeFirstOrThrow();

    expect(thing.madeOn).toBe("2024-02-29");
    expect(thing.madeAt).toEqual(new Date("2026-01-01T00:00:00Z"));
  });

  it("says to run `npm run db:up` when the local Postgres isn't there", async () => {
    // Nothing listens on port 1, as nothing does when the container is down.
    const down = createDb<FixtureDatabase>({
      ...appConnection("fixture"),
      port: 1,
    });
    try {
      await expect(
        down.selectFrom("things").selectAll().execute(),
      ).rejects.toThrow(/localhost:1.*npm run db:up/s);
    } finally {
      await down.destroy();
    }
  });
});
