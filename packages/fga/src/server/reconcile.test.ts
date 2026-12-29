import { testDb } from "@poc/db/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  thingSource,
  type FixtureDatabase,
  type ThingState,
} from "../../test/fixture.ts";
import { platform, recordCoverage, type Tuple } from "../model.ts";
import { fakeTupleStore } from "../testing.ts";
import type { TupleSource } from "./outbox.ts";
import { reconcileTuples } from "./reconcile.ts";

const db = await testDb<FixtureDatabase>();
const owner = await testDb<FixtureDatabase>({ owner: true });

/** Adds a Thing, and empties the outbox the trigger filled, as if drained long ago. */
async function addThing(
  id: string,
  ownerEmail: string,
  { groupId = null, helperEmail = null }: Partial<ThingState> = {},
  archived = false,
) {
  await db
    .insertInto("things")
    .values({ id, ownerEmail, groupId, helperEmail, archived })
    .execute();
  await db.deleteFrom("tupleOutbox").execute();
}

const pending = async () =>
  (
    await db
      .selectFrom("tupleOutbox")
      .select("recordId")
      .orderBy("id")
      .execute()
  ).map((row) => row.recordId);

const platformOf = (id: string): Tuple => ({
  user: platform,
  relation: "platform",
  object: `thing:${id}`,
});
const ownerOf = (id: string, email: string): Tuple => ({
  user: `user:${email}`,
  relation: "owner",
  object: `thing:${id}`,
});
const groupOf = (id: string, group: string): Tuple => ({
  user: `group:${group}`,
  relation: "group",
  object: `thing:${id}`,
});
const member = (user: string): Tuple => ({
  user,
  relation: "member",
  object: "app:thing",
});
const helper = (user: string): Tuple => ({
  user,
  relation: "helper",
  object: "app:thing",
});

const sorted = (tuples: Tuple[]) =>
  [...tuples].sort((a, b) =>
    `${a.object}#${a.relation}@${a.user}`.localeCompare(
      `${b.object}#${b.relation}@${b.user}`,
    ),
  );

afterEach(async () => {
  await owner.deleteFrom("tupleOutbox").execute();
  await owner.deleteFrom("things").execute();
});

describe("reconcileTuples", () => {
  it("writes every record's tuples again, Archived ones included, into a store that lost them", async () => {
    await addThing("t1", "alice@x.test", { groupId: "g1" });
    await addThing("t2", "bob@x.test", { helperEmail: "carol@x.test" }, true);
    const store = fakeTupleStore();

    const reconciled = await reconcileTuples(db, store, thingSource);

    expect(reconciled).toEqual({ records: 2, removed: 0 });
    expect(sorted(store.tuples)).toEqual(
      sorted([
        platformOf("t1"),
        ownerOf("t1", "alice@x.test"),
        groupOf("t1", "g1"),
        platformOf("t2"),
        ownerOf("t2", "bob@x.test"),
        member("user:alice@x.test"),
        member("user:bob@x.test"),
        helper("user:carol@x.test"),
      ]),
    );
    expect(await pending()).toEqual([]);
  });

  it("deletes the memberships and grants of emails no record gives them, keeping the rest", async () => {
    await addThing("t1", "alice@x.test", { helperEmail: "carol@x.test" });
    const store = fakeTupleStore([
      member("user:alice@x.test"),
      member("user:mallory@x.test"),
      helper("user:carol@x.test"),
      helper("user:alice@x.test"),
      // Not a User: left alone.
      member("group:g1#member"),
    ]);

    const reconciled = await reconcileTuples(db, store, thingSource);

    expect(reconciled).toEqual({ records: 1, removed: 2 });
    expect(store.tuples).toContainEqual(member("user:alice@x.test"));
    expect(store.tuples).toContainEqual(helper("user:carol@x.test"));
    expect(store.tuples).toContainEqual(member("group:g1#member"));
    expect(store.tuples).not.toContainEqual(member("user:mallory@x.test"));
    expect(store.tuples).not.toContainEqual(helper("user:alice@x.test"));
  });

  it("changes nothing when run again", async () => {
    await addThing("t1", "alice@x.test", { groupId: "g1" });
    await addThing("t2", "bob@x.test", { helperEmail: "carol@x.test" });
    const store = fakeTupleStore([member("user:mallory@x.test")]);
    await reconcileTuples(db, store, thingSource);
    const before = sorted(store.tuples);
    store.changed = 0;

    const again = await reconcileTuples(db, store, thingSource);

    expect(again).toEqual({ records: 2, removed: 0 });
    expect(store.changed).toBe(0);
    expect(sorted(store.tuples)).toEqual(before);
  });

  it("checks and deletes members 40 emails at a time", async () => {
    await addThing("t1", "alice@x.test");
    const strays = Array.from({ length: 45 }, (_, i) =>
      member(`user:stray${i}@x.test`),
    );
    const store = fakeTupleStore([member("user:alice@x.test"), ...strays]);
    const write = vi.spyOn(store, "write");

    const reconciled = await reconcileTuples(db, store, thingSource);

    expect(reconciled.removed).toBe(45);
    const deletes = write.mock.calls
      .map(([{ deletes }]) => deletes)
      .filter((deletes) => deletes.length > 0);
    // 46 emails in all, Alice's kept: 40 checked, then 6.
    expect(deletes.map((batch) => batch.length)).toEqual([39, 6]);
    expect(store.tuples).toEqual(
      expect.arrayContaining([member("user:alice@x.test")]),
    );
    expect(store.tuples).not.toContainEqual(strays[0]);
  });

  it("enqueues more records than one read takes, in batches", async () => {
    await owner
      .insertInto("things")
      .values(
        Array.from({ length: 520 }, (_, i) => ({
          id: `t${String(i).padStart(3, "0")}`,
          ownerEmail: `u${i % 7}@x.test`,
        })),
      )
      .execute();
    await owner.deleteFrom("tupleOutbox").execute();
    const store = fakeTupleStore();

    const reconciled = await reconcileTuples(db, store, thingSource);

    expect(reconciled).toEqual({ records: 520, removed: 0 });
    expect(
      store.tuples.filter((tuple) => tuple.relation === "owner"),
    ).toHaveLength(520);
    expect(
      store.tuples.filter((tuple) => tuple.relation === "member"),
    ).toHaveLength(7);
    expect(await pending()).toEqual([]);
  });

  it("skips a record that's gone by the time it's read", async () => {
    await addThing("t1", "alice@x.test");
    const store = fakeTupleStore();

    const reconciled = await reconcileTuples(db, store, {
      ...thingSource,
      ids: async () => ["t1", "gone"],
    });

    expect(reconciled.records).toBe(2);
    expect(store.tuples).toContainEqual(ownerOf("t1", "alice@x.test"));
    expect(store.tuples.some((tuple) => tuple.object === "thing:gone")).toBe(
      false,
    );
  });

  it("enqueues nothing for no records", async () => {
    const store = fakeTupleStore([member("user:mallory@x.test")]);

    const reconciled = await reconcileTuples(db, store, thingSource);

    expect(reconciled).toEqual({ records: 0, removed: 1 });
    expect(store.tuples).toEqual([]);
  });

  it("throws if FGA does, leaving what it enqueued for a later drain", async () => {
    await addThing("t1", "alice@x.test");
    const store = fakeTupleStore();
    vi.spyOn(store, "write").mockRejectedValue(new Error("FGA is down"));

    await expect(reconcileTuples(db, store, thingSource)).rejects.toThrow(
      "FGA is down",
    );
    expect(await pending()).toEqual(["t1"]);
  });
});

describe("reconcileTuples, for records linked to coverage", () => {
  /** Things linked to the Country their Group names. */
  const placed: TupleSource<FixtureDatabase, ThingState> = {
    ...thingSource,
    related: (id, { groupId }) =>
      recordCoverage(`thing:${id}`, { country: groupId }),
    linkedOnlyTo: (state, code) => ({ ...state, groupId: code }),
  };
  const link = (id: string, code: string): Tuple => ({
    user: `coverage:${code}`,
    relation: "coverage",
    object: `thing:${id}`,
  });

  it("deletes the links a record's row doesn't give, and nothing else", async () => {
    await addThing("t1", "alice@x.test", { groupId: "GB" });
    await addThing("t2", "bob@x.test");
    const others = [
      groupOf("t1", "g1"),
      { ...link("t1", "FR"), relation: "group" },
      link("elsewhere", "FR"),
    ];
    const store = fakeTupleStore([
      link("t1", "FR"),
      link("t1", "FR-IDF"),
      link("t1", "GB"),
      link("t2", "FR"),
      ...others,
    ]);

    const reconciled = await reconcileTuples(db, store, placed);

    expect(reconciled).toEqual({ records: 2, removed: 3 });
    expect(sorted(store.tuples)).toEqual(
      sorted([
        ...others,
        link("t1", "GB"),
        platformOf("t1"),
        ownerOf("t1", "alice@x.test"),
        platformOf("t2"),
        ownerOf("t2", "bob@x.test"),
        member("user:alice@x.test"),
        member("user:bob@x.test"),
      ]),
    );
    expect(await pending()).toEqual([]);

    store.changed = 0;
    expect(await reconcileTuples(db, store, placed)).toEqual({
      records: 2,
      removed: 0,
    });
    expect(store.changed).toBe(0);
  });

  it("keeps the links of a record whose state it can't read", async () => {
    await addThing("t1", "alice@x.test", { groupId: "GB" });
    const store = fakeTupleStore([link("gone", "FR")]);

    await reconcileTuples(db, store, {
      ...placed,
      ids: async () => ["t1", "gone"],
    });

    expect(store.tuples).toContainEqual(link("gone", "FR"));
  });

  it("keeps a link the record comes to have while it runs", async () => {
    await addThing("t1", "alice@x.test", { groupId: "GB" });
    const store = fakeTupleStore([link("t1", "FR")]);
    const read = store.read.bind(store);
    vi.spyOn(store, "read").mockImplementation(async (filter) => {
      const tuples = await read(filter);
      if (filter.relation === "coverage") {
        await db
          .updateTable("things")
          .set({ groupId: "FR" })
          .where("id", "=", "t1")
          .execute();
      }
      return tuples;
    });

    await reconcileTuples(db, store, placed);

    expect(
      store.tuples.filter(({ relation }) => relation === "coverage"),
    ).toEqual([link("t1", "FR")]);
  });
});
