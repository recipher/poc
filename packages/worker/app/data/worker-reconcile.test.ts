// @vitest-environment node
import { accounts } from "@poc/account/seed";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { reconcileTuples } from "@poc/fga/server";
import { fakeTupleStore } from "@poc/fga/testing";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { workers } from "../../db/seed.ts";
import { workerTuples } from "./worker-tuples.server.ts";
import { createWorkerData } from "./workers.server.ts";

// Its own database, so the tuple outbox and the Workers here are this
// file's alone.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const acme = accounts.find((account) => account.name === "Acme Construction")!;
const sanne = workers.find((worker) => worker.name === "Sanne Visser")!;

const platform = (id: string) => ({
  user: "platform:poc",
  relation: "platform",
  object: `worker:${id}`,
});
const ownerOf = (id: string, email: string) => ({
  user: `user:${email}`,
  relation: "owner",
  object: `worker:${id}`,
});
const accountOf = (id: string, account: string) => ({
  user: `account:${account}`,
  relation: "account",
  object: `worker:${id}`,
});
const coveredBy = (id: string, code: string) => ({
  user: `coverage:${code}`,
  relation: "coverage",
  object: `worker:${id}`,
});
const member = (email: string) => ({
  user: `user:${email}`,
  relation: "member",
  object: "app:worker",
});

let store = fakeTupleStore();

beforeEach(() => {
  // FGA as drift might leave it: nothing of Worker's at all.
  store = fakeTupleStore();
});

describe("reconcileTuples, for Worker", () => {
  it("writes every Worker's tuples and its Owner's membership again", async () => {
    await reconcileTuples(db, store, workerTuples);

    expect(store.tuples).toEqual(
      expect.arrayContaining([
        platform(sanne.id),
        ownerOf(sanne.id, sanne.email),
        accountOf(sanne.id, acme.id),
        coveredBy(sanne.id, "NL"),
        coveredBy(sanne.id, "NL-UT"),
        member(sanne.email),
      ]),
    );
  });

  it("deletes the links to a Country and Region the Worker has left", async () => {
    store = fakeTupleStore([
      coveredBy(sanne.id, "GB"),
      coveredBy(sanne.id, "GB-SCT"),
      coveredBy(sanne.id, "NL"),
    ]);

    const { removed } = await reconcileTuples(db, store, workerTuples);

    expect(removed).toBe(2);
    expect(
      store.tuples.filter(
        ({ relation, object }) =>
          relation === "coverage" && object === `worker:${sanne.id}`,
      ),
    ).toEqual([coveredBy(sanne.id, "NL"), coveredBy(sanne.id, "NL-UT")]);
  });

  it("deletes the membership of a User who owns no Worker, and leaves other tuples alone", async () => {
    const elsewhere = {
      user: "user:nobody@example.com",
      relation: "member",
      object: "app:account",
    };
    store = fakeTupleStore([
      member("nobody@example.com"),
      member(sanne.email),
      elsewhere,
    ]);

    const { removed } = await reconcileTuples(db, store, workerTuples);

    expect(removed).toBe(1);
    expect(store.tuples).not.toContainEqual(member("nobody@example.com"));
    expect(store.tuples).toContainEqual(member(sanne.email));
    expect(store.tuples).toContainEqual(elsewhere);
  });

  it("keeps the membership of an Owner whose only Worker is Archived", async () => {
    const data = createWorkerData(db, alice, memoryPublisher(), store);
    const added = await data.addWorker({
      name: "Mia Novak",
      role: "Painter",
      location: "York",
      status: "Active",
      country: "GB",
      region: null,
      email: "mia@novak.test",
      startDate: "2026-02-02",
      accountId: acme.id,
    });
    if (!added.ok) throw new Error(added.failure);
    await data.archiveWorker(added.value.id);
    store = fakeTupleStore([member("mia@novak.test")]);

    await reconcileTuples(db, store, workerTuples);

    expect(store.tuples).toContainEqual(member("mia@novak.test"));
    expect(store.tuples).toContainEqual(
      ownerOf(added.value.id, "mia@novak.test"),
    );
  });

  it("changes nothing when run a second time", async () => {
    store = fakeTupleStore([
      member("nobody@example.com"),
      coveredBy(sanne.id, "GB"),
    ]);
    await reconcileTuples(db, store, workerTuples);
    const after = [...store.tuples];
    store.changed = 0;

    const { removed } = await reconcileTuples(db, store, workerTuples);

    expect(removed).toBe(0);
    expect(store.changed).toBe(0);
    expect(store.tuples).toEqual(after);
  });

  it("leaves the tuple outbox empty", async () => {
    await reconcileTuples(db, store, workerTuples);

    expect(
      await db.selectFrom("tupleOutbox").select("recordId").execute(),
    ).toEqual([]);
  });
});
