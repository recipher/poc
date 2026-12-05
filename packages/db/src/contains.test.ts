import { describe, expect, it } from "vitest";

import type { FixtureDatabase } from "../test/fixture.ts";
import { contains } from "./contains.ts";
import { testDb } from "./testing/index.ts";

const db = await testDb<FixtureDatabase>();

describe("contains", () => {
  it("wraps the trimmed query for a substring match", () => {
    expect(contains("  chen ")).toBe("%chen%");
  });

  it("escapes %, _ and \\ so they match themselves", () => {
    expect(contains("50%_a\\b")).toBe("%50\\%\\_a\\\\b%");
  });

  it("adds no condition for an empty or blank query", () => {
    expect(contains("")).toBeUndefined();
    expect(contains("   ")).toBeUndefined();
  });
});

describe("contains, in Postgres", () => {
  const names = async (query: string) =>
    (
      await db
        .selectFrom("things")
        .select("name")
        .$call((qb) => {
          const pattern = contains(query);
          return pattern ? qb.where("name", "ilike", pattern) : qb;
        })
        .orderBy("name")
        .execute()
    ).map((thing) => thing.name);

  it("matches %, _ and \\ literally", async () => {
    expect(await names("0% o")).toEqual(["50% off_cuts\\"]);
    expect(await names("f_c")).toEqual(["50% off_cuts\\"]);
    expect(await names("s\\")).toEqual(["50% off_cuts\\"]);
    expect(await names("%")).toEqual(["50% off_cuts\\"]);
    expect(await names("_")).toEqual(["50% off_cuts\\"]);
  });

  it("ignores case, and matches every row for a blank query", async () => {
    expect(await names("SPAN")).toEqual(["Spanner"]);
    expect(await names(" ")).toEqual(["50% off_cuts\\", "Spanner"]);
  });
});
