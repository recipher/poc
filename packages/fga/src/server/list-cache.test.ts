import { testDb } from "@poc/db/testing";
import { afterEach, describe, expect, it } from "vitest";

import type { FixtureDatabase } from "../../test/fixture.ts";
import { listCache } from "./list-cache.ts";

const db = await testDb<FixtureDatabase>();
const owner = await testDb<FixtureDatabase>({ owner: true });

const cache = listCache(db);

const key = (email: string, relation = "can_view", type = "worker") => ({
  email,
  relation,
  type,
});

const at = new Date("2026-12-15T10:00:00Z");

afterEach(async () => {
  await owner.deleteFrom("listCache").execute();
});

describe("listCache", () => {
  it("has nothing for a User it hasn't cached", async () => {
    expect(await cache.get(key("alice@x.test"))).toBeUndefined();
  });

  it("gives back what it was given, by email, relation and type", async () => {
    await cache.put(key("alice@x.test"), { ids: ["w1", "w2"], fetchedAt: at });
    await cache.put(key("alice@x.test", "can_edit"), {
      ids: ["w1"],
      fetchedAt: at,
    });
    await cache.put(key("alice@x.test", "can_view", "account"), {
      ids: [],
      fetchedAt: at,
    });

    expect(await cache.get(key("alice@x.test"))).toEqual({
      ids: ["w1", "w2"],
      fetchedAt: at,
    });
    expect(await cache.get(key("alice@x.test", "can_edit"))).toEqual({
      ids: ["w1"],
      fetchedAt: at,
    });
    expect(await cache.get(key("alice@x.test", "can_view", "account"))).toEqual(
      { ids: [], fetchedAt: at },
    );
    expect(await cache.get(key("bob@x.test"))).toBeUndefined();
  });

  it("replaces an answer it holds already", async () => {
    const later = new Date("2026-12-15T10:05:00Z");
    await cache.put(key("alice@x.test"), { ids: ["w1", "w2"], fetchedAt: at });

    await cache.put(key("alice@x.test"), { ids: ["w3"], fetchedAt: later });

    expect(await cache.get(key("alice@x.test"))).toEqual({
      ids: ["w3"],
      fetchedAt: later,
    });
  });

  it("clears a User's answers by setting them to the epoch, keeping their ids, as the App's role can't delete", async () => {
    await cache.put(key("alice@x.test"), { ids: ["w1"], fetchedAt: at });
    await cache.put(key("alice@x.test", "can_edit", "account"), {
      ids: ["a1"],
      fetchedAt: at,
    });
    await cache.put(key("bob@x.test"), { ids: ["w2"], fetchedAt: at });
    await cache.put(key("carol@x.test"), { ids: ["w3"], fetchedAt: at });

    await cache.clear(["alice@x.test", "bob@x.test"]);

    expect(await cache.get(key("alice@x.test"))).toEqual({
      ids: ["w1"],
      fetchedAt: new Date(0),
    });
    expect(await cache.get(key("alice@x.test", "can_edit", "account"))).toEqual(
      { ids: ["a1"], fetchedAt: new Date(0) },
    );
    expect(await cache.get(key("bob@x.test"))).toEqual({
      ids: ["w2"],
      fetchedAt: new Date(0),
    });
    expect(await cache.get(key("carol@x.test"))).toEqual({
      ids: ["w3"],
      fetchedAt: at,
    });
  });

  it("clears nothing when given no emails", async () => {
    await cache.put(key("alice@x.test"), { ids: ["w1"], fetchedAt: at });

    await cache.clear([]);

    expect(await cache.get(key("alice@x.test"))).toEqual({
      ids: ["w1"],
      fetchedAt: at,
    });
  });

  it("works in a transaction, as a drain's", async () => {
    await db.transaction().execute(async (trx) => {
      await listCache<FixtureDatabase>(trx).put(key("alice@x.test"), {
        ids: ["w1"],
        fetchedAt: at,
      });
      expect(
        await listCache<FixtureDatabase>(trx).get(key("alice@x.test")),
      ).toEqual({
        ids: ["w1"],
        fetchedAt: at,
      });
    });
  });
});
