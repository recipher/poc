import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql, type Kysely } from "kysely";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  thingSource,
  type FixtureDatabase,
  type ThingState,
} from "../../test/fixture.ts";
import { platform, type Tuple } from "../model.ts";
import { fakeWriter } from "../testing.ts";
import { listCache } from "./list-cache.ts";
import {
  drainTupleOutbox,
  drainTuplesAfterWrite,
  lockEmails,
  tupleSweepHandler,
  type TupleSource,
} from "./outbox.ts";

const db = await testDb<FixtureDatabase>();
const owner = await testDb<FixtureDatabase>({ owner: true });

const at = new Date("2026-12-15T10:00:00Z");

/** Adds a Thing, which the trigger enqueues. */
async function addThing(
  id: string,
  ownerEmail: string,
  { groupId = null, helperEmail = null }: Partial<ThingState> = {},
) {
  await db
    .insertInto("things")
    .values({ id, ownerEmail, groupId, helperEmail })
    .execute();
}

async function updateThing(id: string, changes: Partial<ThingState>) {
  await db.updateTable("things").set(changes).where("id", "=", id).execute();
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
const member = (email: string): Tuple => ({
  user: `user:${email}`,
  relation: "member",
  object: "app:thing",
});
const helper = (email: string): Tuple => ({
  user: `user:${email}`,
  relation: "helper",
  object: "app:thing",
});

/** `source`, but counting `clearLists`' calls. */
function watched(
  source: TupleSource<FixtureDatabase, ThingState> = thingSource,
) {
  const clears: { emails: string[]; states: ThingState[] }[] = [];
  return {
    clears,
    source: {
      ...source,
      async clearLists(trx, emails, states) {
        clears.push({ emails: [...emails].sort(), states });
        await source.clearLists?.(trx, emails, states);
      },
    } satisfies TupleSource<FixtureDatabase, ThingState>,
  };
}

afterEach(async () => {
  vi.useRealTimers();
  await owner.deleteFrom("tupleOutbox").execute();
  await owner.deleteFrom("things").execute();
  await owner.deleteFrom("listCache").execute();
});

describe("drainTupleOutbox", () => {
  it("writes a new record's tuples and its Owner's and Helper's memberships, then empties the outbox", async () => {
    await addThing("t1", "Alice@X.test ", {
      groupId: "g1",
      helperEmail: "Bob@x.test",
    });
    const writer = fakeWriter();

    await drainTupleOutbox(db, writer, thingSource);

    expect(writer.written).toEqual(
      expect.arrayContaining([
        platformOf("t1"),
        ownerOf("t1", "alice@x.test"),
        groupOf("t1", "g1"),
        member("alice@x.test"),
        helper("bob@x.test"),
      ]),
    );
    expect(writer.written).toHaveLength(5);
    expect(writer.deleted).toEqual([]);
    expect(await pending()).toEqual([]);
  });

  it("writes nothing and calls nothing when the outbox is empty", async () => {
    const writer = fakeWriter();
    const { source, clears } = watched();

    await drainTupleOutbox(db, writer, source);

    expect(writer.written).toEqual([]);
    expect(clears).toEqual([]);
  });

  it("deletes the tuples a record no longer has, and the old Owner's membership when they own nothing else", async () => {
    await addThing("t1", "alice@x.test", { groupId: "g1" });
    await updateThing("t1", { ownerEmail: "bob@x.test", groupId: "g2" });
    const writer = fakeWriter();

    await drainTupleOutbox(db, writer, thingSource);

    expect(writer.written).toEqual(
      expect.arrayContaining([
        platformOf("t1"),
        ownerOf("t1", "bob@x.test"),
        groupOf("t1", "g2"),
        member("bob@x.test"),
      ]),
    );
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        ownerOf("t1", "alice@x.test"),
        groupOf("t1", "g1"),
        member("alice@x.test"),
      ]),
    );
    expect(writer.deleted).not.toContainEqual(platformOf("t1"));
  });

  it("keeps the old Owner's membership while they still own another record", async () => {
    await addThing("t1", "alice@x.test");
    await addThing("t2", "alice@x.test");
    await drainTupleOutbox(db, fakeWriter(), thingSource);
    await updateThing("t1", { ownerEmail: "bob@x.test" });
    const writer = fakeWriter();

    await drainTupleOutbox(db, writer, thingSource);

    expect(writer.written).toContainEqual(member("alice@x.test"));
    expect(writer.deleted).not.toContainEqual(member("alice@x.test"));
    expect(writer.deleted).toContainEqual(ownerOf("t1", "alice@x.test"));
  });

  it("deletes a grant once no record grants it, and keeps it while one does", async () => {
    await addThing("t1", "alice@x.test", { helperEmail: "carol@x.test" });
    await addThing("t2", "alice@x.test", { helperEmail: "dan@x.test" });
    await addThing("t3", "alice@x.test", { helperEmail: "dan@x.test" });
    await drainTupleOutbox(db, fakeWriter(), thingSource);
    await updateThing("t1", { helperEmail: null });
    await updateThing("t2", { helperEmail: null });
    const writer = fakeWriter();

    await drainTupleOutbox(db, writer, thingSource);

    expect(writer.deleted).toContainEqual(helper("carol@x.test"));
    expect(writer.written).toContainEqual(helper("dan@x.test"));
    expect(writer.deleted).not.toContainEqual(helper("dan@x.test"));
  });

  it("writes a record's tuples once for several rows, as its row says now", async () => {
    await addThing("t1", "alice@x.test");
    await updateThing("t1", { ownerEmail: "bob@x.test" });
    await updateThing("t1", { ownerEmail: "carol@x.test" });
    const writer = fakeWriter();

    await drainTupleOutbox(db, writer, thingSource);

    expect(
      writer.written.filter((tuple) => tuple.relation === "owner"),
    ).toEqual([ownerOf("t1", "carol@x.test")]);
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        ownerOf("t1", "alice@x.test"),
        ownerOf("t1", "bob@x.test"),
        member("alice@x.test"),
        member("bob@x.test"),
      ]),
    );
    expect(await pending()).toEqual([]);
  });

  it("deletes the tuples of a record that's gone", async () => {
    await db
      .insertInto("tupleOutbox")
      .values({
        recordId: "gone",
        before: null,
        after: JSON.stringify({
          ownerEmail: "alice@x.test",
          groupId: "g1",
          helperEmail: null,
        }),
      })
      .execute();
    const writer = fakeWriter();

    await drainTupleOutbox(db, writer, thingSource);

    expect(writer.written).toEqual([]);
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        platformOf("gone"),
        ownerOf("gone", "alice@x.test"),
        groupOf("gone", "g1"),
        member("alice@x.test"),
      ]),
    );
  });

  it("gives a record whose Owner FGA can't know no owner tuple and no membership, and logs it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await addThing("t1", "al#ice@x.test");
    const writer = fakeWriter();

    await drainTupleOutbox(db, writer, thingSource);

    expect(writer.written).toEqual([platformOf("t1")]);
    expect(error).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledWith(
      "FGA can't know thing:t1's Owner by their email: it has no owner tuple.",
    );
    expect(await pending()).toEqual([]);
  });

  it("clears the cached lists of every email the batch touched, and those it's asked to, once FGA has the tuples", async () => {
    await addThing("t1", "alice@x.test", { helperEmail: "bob@x.test" });
    await updateThing("t1", { ownerEmail: "carol@x.test" });
    for (const email of [
      "alice@x.test",
      "bob@x.test",
      "carol@x.test",
      "dan@x.test",
      "erin@x.test",
    ]) {
      await listCache(db).put(
        { email, relation: "can_view", type: "thing" },
        { ids: ["t0"], fetchedAt: at },
      );
    }
    const { source, clears } = watched();

    await drainTupleOutbox(db, fakeWriter(), source, {
      clearing: [" Dan@X.test", "bad#email"],
    });

    expect(clears).toHaveLength(1);
    expect(clears[0]!.emails).toEqual([
      "alice@x.test",
      "bob@x.test",
      "carol@x.test",
      "dan@x.test",
    ]);
    expect(clears[0]!.states).toContainEqual({
      ownerEmail: "carol@x.test",
      groupId: null,
      helperEmail: "bob@x.test",
    });
    const fetched = await db
      .selectFrom("listCache")
      .select(["email", "fetchedAt"])
      .orderBy("email")
      .execute();
    expect(fetched).toEqual([
      { email: "alice@x.test", fetchedAt: new Date(0) },
      { email: "bob@x.test", fetchedAt: new Date(0) },
      { email: "carol@x.test", fetchedAt: new Date(0) },
      { email: "dan@x.test", fetchedAt: new Date(0) },
      { email: "erin@x.test", fetchedAt: at },
    ]);
  });

  it("drains without clearing lists for a source that has no list cache", async () => {
    await addThing("t1", "alice@x.test");
    const { type, read, owner, owning, ids } = thingSource;
    const bare = { type, read, owner, owning, ids };
    const writer = fakeWriter();

    await drainTupleOutbox(db, writer, bare);

    expect(writer.written).toEqual(
      expect.arrayContaining([
        platformOf("t1"),
        ownerOf("t1", "alice@x.test"),
        member("alice@x.test"),
      ]),
    );
    expect(writer.written).toHaveLength(3);
    expect(await pending()).toEqual([]);
  });

  it("writes no owner and no membership for a source whose records have no Owner, under the objects it names", async () => {
    // One outbox for two kinds of record, as Entities' members are: the
    // state says which.
    await addThing("t1", "alice@x.test", { helperEmail: "bob@x.test" });
    await addThing("t2", "alice@x.test", { groupId: "g1" });
    const { read, ids, grants } = thingSource;
    const kindOf = ({ groupId }: ThingState) => (groupId ? "crate" : "box");
    const ownerless: TupleSource<FixtureDatabase, ThingState> = {
      type: "things",
      object: (id, state) => `${kindOf(state)}:${id}`,
      read,
      ids,
      grants,
    };
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const writer = fakeWriter();

    await drainTupleOutbox(db, writer, ownerless);

    expect(writer.written).toEqual(
      expect.arrayContaining([
        { user: platform, relation: "platform", object: "box:t1" },
        { user: platform, relation: "platform", object: "crate:t2" },
        helper("bob@x.test"),
      ]),
    );
    expect(writer.written).toHaveLength(3);
    expect(writer.deleted).toEqual([]);
    expect(error).not.toHaveBeenCalled();
    expect(await pending()).toEqual([]);
  });

  it("goes 10 rows a transaction, oldest first, until the outbox is empty", async () => {
    for (let i = 10; i < 35; i++) await addThing(`t${i}`, `u${i}@x.test`);
    const writer = fakeWriter();
    const write = vi.spyOn(writer, "write");

    await drainTupleOutbox(db, writer, thingSource);

    expect(write).toHaveBeenCalledTimes(3);
    const owners = write.mock.calls.map(([{ writes }]) =>
      writes
        .filter((tuple) => tuple.relation === "owner")
        .map((tuple) => tuple.object),
    );
    expect(owners.map((batch) => batch.length)).toEqual([10, 10, 5]);
    expect(owners[0]![0]).toBe("thing:t10");
    expect(await pending()).toEqual([]);
  });

  it("starts no batch once its budget is spent, leaving the rest", async () => {
    for (let i = 10; i < 35; i++) await addThing(`t${i}`, `u${i}@x.test`);

    await drainTupleOutbox(db, fakeWriter(), thingSource, { budgetMs: 0 });

    expect(await pending()).toHaveLength(15);
  });

  it("throws the writer's error, leaving the batch for a later drain", async () => {
    await addThing("t1", "alice@x.test");
    const { source, clears } = watched();

    await expect(
      drainTupleOutbox(db, fakeWriter({ failing: true }), source),
    ).rejects.toThrow("failing (fakeWriter)");

    expect(await pending()).toEqual(["t1"]);
    expect(clears).toEqual([]);
  });

  it("skips the rows another drain holds", async () => {
    await addThing("t1", "alice@x.test");
    await addThing("t2", "bob@x.test");
    const writer = fakeWriter();

    await owner.transaction().execute(async (trx) => {
      await trx
        .selectFrom("tupleOutbox")
        .select("id")
        .where("recordId", "=", "t1")
        .forUpdate()
        .execute();

      await drainTupleOutbox(db, writer, thingSource);
    });

    expect(writer.written).toContainEqual(ownerOf("t2", "bob@x.test"));
    expect(writer.written).not.toContainEqual(ownerOf("t1", "alice@x.test"));
    expect(await pending()).toEqual(["t1"]);
  });
});

describe("drainTuplesAfterWrite", () => {
  it("drains the outbox", async () => {
    await addThing("t1", "alice@x.test");
    const writer = fakeWriter();

    await drainTuplesAfterWrite(db, writer, thingSource);

    expect(writer.written).toContainEqual(ownerOf("t1", "alice@x.test"));
    expect(await pending()).toEqual([]);
  });

  it("logs a failed drain and never throws, leaving the rows for the sweep", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await addThing("t1", "alice@x.test");

    await drainTuplesAfterWrite(db, fakeWriter({ failing: true }), thingSource);

    expect(error).toHaveBeenCalledWith(
      "Couldn't write the tuple outbox to FGA after a write; the sweep will.",
      expect.any(Error),
    );
    expect(await pending()).toEqual(["t1"]);
  });
});

const {
  rows: [{ database }],
} = await sql<{
  database: string;
}>`select current_database() as database`.execute(db);

describe("tupleSweepHandler", () => {
  const connection = () => appConnection("fga", database!);

  it("drains the outbox on its own connection", async () => {
    await addThing("t1", "alice@x.test");
    const writer = fakeWriter();

    await tupleSweepHandler({ connection, writer, source: thingSource })();

    expect(writer.written).toContainEqual(ownerOf("t1", "alice@x.test"));
    expect(await pending()).toEqual([]);
  });

  it("throws when a drain fails, so the run shows as failed", async () => {
    await addThing("t1", "alice@x.test");

    await expect(
      tupleSweepHandler({
        connection,
        writer: fakeWriter({ failing: true }),
        source: thingSource,
      })(),
    ).rejects.toThrow("failing (fakeWriter)");
    expect(await pending()).toEqual(["t1"]);
  });
});

describe("lockEmails", () => {
  /** The advisory locks this session holds. */
  const advisoryLocks = async (trx: Kysely<FixtureDatabase>) =>
    (
      await sql<{ count: number }>`
        select count(*)::int as count from pg_locks
        where locktype = 'advisory' and pid = pg_backend_pid()`.execute(trx)
    ).rows[0]!.count;

  it("takes one lock per email, held until the transaction ends", async () => {
    await db.transaction().execute(async (trx) => {
      await lockEmails<FixtureDatabase>(trx, "thing", [
        "alice@x.test",
        "bob@x.test",
        "alice@x.test",
      ]);
      expect(await advisoryLocks(trx)).toBe(2);
    });

    expect(await advisoryLocks(db)).toBe(0);
  });

  it("takes nothing for no emails", async () => {
    await db.transaction().execute(async (trx) => {
      await lockEmails<FixtureDatabase>(trx, "thing", []);
      expect(await advisoryLocks(trx)).toBe(0);
    });
  });

  it("makes another transaction wait for the same email's lock", async () => {
    const order: string[] = [];
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const taken = new Promise<void>((resolve) => (locked = resolve));

    const first = db.transaction().execute(async (trx) => {
      await lockEmails<FixtureDatabase>(trx, "thing", ["alice@x.test"]);
      locked();
      await held;
      order.push("first done");
    });
    await taken;
    const second = owner.transaction().execute(async (trx) => {
      await lockEmails<FixtureDatabase>(trx, "thing", ["alice@x.test"]);
      order.push("second locked");
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    release();
    await Promise.all([first, second]);

    expect(order).toEqual(["first done", "second locked"]);
  });

  it("doesn't wait for a lock of another type's", async () => {
    await db.transaction().execute(async (trx) => {
      await lockEmails<FixtureDatabase>(trx, "thing", ["alice@x.test"]);
      await owner.transaction().execute(async (other) => {
        await lockEmails<FixtureDatabase>(other, "widget", ["alice@x.test"]);
      });
    });
  });
});
