import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { FixtureDatabase } from "../../test/fixture.ts";
import { applyToCopy, seedCopy } from "./index.ts";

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
    await applyToCopy(db, "thingCopies", thing("T1", "Crane", 3));

    expect(await copy("T1")).toEqual(thing("T1", "Crane", 3));
  });

  it("overwrites a record with a higher version", async () => {
    await applyToCopy(db, "thingCopies", thing("T2", "Crane", 1));
    await applyToCopy(db, "thingCopies", {
      ...thing("T2", "Tower crane", 2),
      archived: true,
    });

    expect(await copy("T2")).toEqual({
      ...thing("T2", "Tower crane", 2),
      archived: true,
    });
  });

  it("ignores a duplicate or an older version", async () => {
    await applyToCopy(db, "thingCopies", thing("T3", "Crane", 2));
    await applyToCopy(db, "thingCopies", thing("T3", "Duplicate", 2));
    await applyToCopy(db, "thingCopies", thing("T3", "Older", 1));

    expect(await copy("T3")).toEqual(thing("T3", "Crane", 2));
  });
});

describe("seeding a Copy", () => {
  it("adds the seeded records it lacks at version 1, un-Archived", async () => {
    await seedCopy(db, "thingCopies", [
      { id: "S1", name: "Crane" },
      { id: "S2", name: "Hoist" },
    ]);

    expect(await copy("S1")).toEqual(thing("S1", "Crane", 1));
    expect(await copy("S2")).toEqual(thing("S2", "Hoist", 1));
  });

  it("leaves a record Events have moved on", async () => {
    await applyToCopy(db, "thingCopies", {
      ...thing("S3", "Tower crane", 4),
      archived: true,
    });

    await seedCopy(db, "thingCopies", [{ id: "S3", name: "Crane" }]);

    expect(await copy("S3")).toEqual({
      ...thing("S3", "Tower crane", 4),
      archived: true,
    });
  });

  it("does nothing for no records", async () => {
    await expect(seedCopy(db, "thingCopies", [])).resolves.toBeUndefined();
  });
});
