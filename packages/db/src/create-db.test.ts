import { describe, expect, it } from "vitest";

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
});
