// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases change which sets are the defaults, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());

/** Leaves only the seeded defaults, still the defaults. */
afterEach(() => removeAddedMilestoneSets(owner));

/** The id of the set called `name`. */
async function idOf(name: string) {
  const { id } = await owner
    .selectFrom("milestoneSets")
    .select("id")
    .where("name", "=", name)
    .executeTakeFirstOrThrow();
  return id;
}

/**
 * The names of the defaults of `frequency` (`null` for the Off-cycle
 * pool) and `kind`.
 */
async function defaultsOf(
  frequency: "monthly" | "weekly" | null,
  kind: "internal" | "external",
) {
  const rows = await owner
    .selectFrom("milestoneSets")
    .select("name")
    .where("frequency", frequency === null ? "is" : "=", frequency)
    .where("kind", "=", kind)
    .where("isDefault", "=", true)
    .execute();
  return rows.map(({ name }) => name);
}

/** The set's Changes, newest first, as kind, Author and fields. */
async function changesOf(id: string) {
  const { changes } = await data.listMilestoneSetChanges(id);
  return changes.map(({ kind, by, before, after }) => ({
    kind,
    by: by.name,
    before,
    after,
  }));
}

describe("makeMilestoneSetDefault", () => {
  it("makes the set its frequency and kind's default, taking it from the set that had it, with a Change on each", async () => {
    const id = await addMilestoneSet(owner, {
      name: "Busy monthly",
      frequency: "monthly",
      kind: "internal",
    });
    const old = await idOf("Monthly (internal)");

    expect(await data.makeMilestoneSetDefault(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ id, isDefault: true }),
    });

    expect(await defaultsOf("monthly", "internal")).toEqual(["Busy monthly"]);
    expect(await defaultsOf("monthly", "external")).toEqual([
      "Monthly (external)",
    ]);
    expect((await changesOf(id))[0]).toEqual({
      kind: "edited",
      by: "Alice",
      before: { default: false },
      after: { default: true },
    });
    expect((await changesOf(old))[0]).toEqual({
      kind: "edited",
      by: "Alice",
      before: { default: true },
      after: { default: false },
    });
  });

  it("leaves exactly one default when two sets are made it at once", async () => {
    const first = await addMilestoneSet(owner, {
      name: "First",
      frequency: "weekly",
    });
    const second = await addMilestoneSet(owner, {
      name: "Second",
      frequency: "weekly",
    });

    const results = await Promise.all([
      data.makeMilestoneSetDefault(first),
      data.makeMilestoneSetDefault(second),
    ]);

    expect(results.map(({ ok }) => ok)).toEqual([true, true]);
    const defaults = await defaultsOf("weekly", "internal");
    expect(defaults).toHaveLength(1);
    expect(["First", "Second"]).toContain(defaults[0]);
  });

  it("makes an Off-cycle milestone set its kind's default in the Off-cycle pool, and no Pay frequency's", async () => {
    const id = await addMilestoneSet(owner, {
      name: "Bonus run",
      frequency: null,
      kind: "internal",
    });

    expect(await data.makeMilestoneSetDefault(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ id, isDefault: true }),
    });

    expect(await defaultsOf(null, "internal")).toEqual(["Bonus run"]);
    expect(await defaultsOf(null, "external")).toEqual([
      "Off-cycle (external)",
    ]);
    expect(await defaultsOf("weekly", "internal")).toEqual([
      "Weekly (internal)",
    ]);
  });

  it("writes nothing for the default already", async () => {
    const id = await idOf("Monthly (internal)");
    const before = await changesOf(id);

    expect(await data.makeMilestoneSetDefault(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ isDefault: true }),
    });
    expect(await changesOf(id)).toEqual(before);
  });

  it("refuses an Archived set, and writes nothing", async () => {
    const id = await addMilestoneSet(owner, { name: "Old", archived: true });

    expect(await data.makeMilestoneSetDefault(id)).toEqual({
      ok: false,
      failure: "archived",
    });
    expect(await defaultsOf("weekly", "internal")).toEqual([
      "Weekly (internal)",
    ]);
    expect(await changesOf(id)).toEqual([]);
  });

  it.each(["nope", newId()])("finds nothing for %s", async (id) => {
    expect(await data.makeMilestoneSetDefault(id)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});

describe("archiveMilestoneSet", () => {
  it("Archives the set, keeping its versions, with an Archived Change", async () => {
    const id = await addMilestoneSet(owner, { name: "Spare", versions: 3 });

    expect(await data.archiveMilestoneSet(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ id, archived: true }),
    });

    expect(await data.findMilestoneSet(id)).toEqual(
      expect.objectContaining({
        archived: true,
        latestVersion: 3,
        version: expect.objectContaining({ number: 3 }),
      }),
    );
    expect(await changesOf(id)).toEqual([
      {
        kind: "archived",
        by: "Alice",
        before: { archived: false },
        after: { archived: true },
      },
    ]);
  });

  it("writes nothing for an Archived set", async () => {
    const id = await addMilestoneSet(owner, { name: "Old", archived: true });

    expect(await data.archiveMilestoneSet(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ archived: true }),
    });
    expect(await changesOf(id)).toEqual([]);
  });

  it("refuses the default, and writes nothing", async () => {
    const id = await idOf("Weekly (internal)");
    const before = await changesOf(id);

    expect(await data.archiveMilestoneSet(id)).toEqual({
      ok: false,
      failure: "default",
    });
    expect(await data.findMilestoneSet(id)).toEqual(
      expect.objectContaining({ archived: false, isDefault: true }),
    );
    expect(await changesOf(id)).toEqual(before);
  });

  it.each(["nope", newId()])("finds nothing for %s", async (id) => {
    expect(await data.archiveMilestoneSet(id)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});

describe("restoreMilestoneSet", () => {
  it("restores the set, with a Restored Change", async () => {
    const id = await addMilestoneSet(owner, { name: "Spare" });
    await data.archiveMilestoneSet(id);

    expect(await data.restoreMilestoneSet(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ id, name: "Spare", archived: false }),
    });
    expect((await changesOf(id))[0]).toEqual({
      kind: "restored",
      by: "Alice",
      before: { archived: true },
      after: { archived: false },
    });
  });

  it("writes nothing for an open set", async () => {
    const id = await addMilestoneSet(owner, { name: "Spare" });

    expect(await data.restoreMilestoneSet(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ archived: false }),
    });
    expect(await changesOf(id)).toEqual([]);
  });

  it.each(["nope", newId()])("finds nothing for %s", async (id) => {
    expect(await data.restoreMilestoneSet(id)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});
