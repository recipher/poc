import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { FixtureDatabase } from "../../test/fixture.ts";
import { applyToCopy } from "./index.ts";

const db = await testDb<FixtureDatabase>();

const copy = (id: string) =>
  db
    .selectFrom("thingCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

const thing = (id: string, name: string, version: number) => ({
  id,
  name,
  archived: false,
  version,
});

describe("applying a record to a Copy", () => {
  it("adds a record the Copy hasn't seen", async () => {
    expect(await applyToCopy(db, "thingCopies", thing("T1", "Crane", 3))).toBe(
      true,
    );

    expect(await copy("T1")).toEqual(thing("T1", "Crane", 3));
  });

  it("overwrites a record with a higher version", async () => {
    await applyToCopy(db, "thingCopies", thing("T2", "Crane", 1));
    const changed = await applyToCopy(db, "thingCopies", {
      ...thing("T2", "Tower crane", 2),
      archived: true,
    });

    expect(changed).toBe(true);
    expect(await copy("T2")).toEqual({
      ...thing("T2", "Tower crane", 2),
      archived: true,
    });
  });

  it("ignores a duplicate version, and says it changed nothing", async () => {
    await applyToCopy(db, "thingCopies", thing("T3", "Crane", 2));
    const changed = await applyToCopy(
      db,
      "thingCopies",
      thing("T3", "Duplicate", 2),
    );

    expect(changed).toBe(false);
    expect(await copy("T3")).toEqual(thing("T3", "Crane", 2));
  });

  it("ignores an older version, and says it changed nothing", async () => {
    await applyToCopy(db, "thingCopies", thing("T4", "Crane", 2));
    const changed = await applyToCopy(
      db,
      "thingCopies",
      thing("T4", "Older", 1),
    );

    expect(changed).toBe(false);
    expect(await copy("T4")).toEqual(thing("T4", "Crane", 2));
  });
});
