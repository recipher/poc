// @vitest-environment node
import { accounts } from "@poc/account/seed";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { drainTupleOutbox, listCache } from "@poc/fga/server";
import { administratorGrants, fakeAsker, fakeWriter } from "@poc/fga/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import type { WorkerInput } from "./worker-input.server.ts";
import { workerTuples } from "./worker-tuples.server.ts";
import { createWorkerData, moveWorkerEmail } from "./workers.server.ts";

// Its own database, so the list cache and tuple outbox here are this file's.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const writer = fakeWriter();
const data = createWorkerData(db, alice, memoryPublisher(), writer);
const cache = listCache(db);

const account = (name: string) =>
  accounts.find((account) => account.name === name)!;
const acme = account("Acme Construction");
const brightside = account("Brightside Homes");
const sanne = workers.find((worker) => worker.name === "Sanne Visser")!;
const acmeWorkers = workers.filter((worker) => worker.accountId === acme.id);

let n = 0;
/** A new Worker's input, with an email of its own. */
function input(fields: Partial<WorkerInput> = {}): WorkerInput {
  n += 1;
  return {
    name: `Lists ${n}`,
    role: "Painter",
    location: "York",
    status: "Active",
    country: "GB",
    region: null,
    email: `lee${n}@lists.test`,
    startDate: "2026-02-02",
    accountId: null,
    ...fields,
  };
}

async function added(fields: Partial<WorkerInput> = {}) {
  const worker = input(fields);
  const result = await data.addWorker(worker);
  if (!result.ok) throw new Error(result.failure);
  return { id: result.value.id, input: worker };
}

const key = (email: string, type = "worker", relation = "can_view") => ({
  email,
  relation,
  type,
});
const fetched = new Date("2026-12-09T09:00:00Z");
/** Each of `emails` has a cached answer, fetched at `fetched`. */
async function cached(...emails: string[]) {
  for (const email of emails) {
    await cache.put(key(email), { ids: ["x"], fetchedAt: fetched });
  }
}
const fetchedAt = async (email: string) =>
  (await cache.get(key(email)))?.fetchedAt;
const cleared = new Date(0);

beforeEach(async () => {
  // What the seed left, written before each test, so each sees only its own.
  await drainTupleOutbox(db, writer, workerTuples);
  writer.clear();
  writer.failing = false;
});

describe("the list cache in Worker's database", () => {
  it("gives back the answer put, and clears it to the epoch", async () => {
    await cache.put(key("pat@lists.test"), {
      ids: ["1", "2"],
      fetchedAt: fetched,
    });
    expect(await cache.get(key("pat@lists.test"))).toEqual({
      ids: ["1", "2"],
      fetchedAt: fetched,
    });

    await cache.clear(["pat@lists.test"]);

    expect(await cache.get(key("pat@lists.test"))).toEqual({
      ids: ["1", "2"],
      fetchedAt: cleared,
    });
  });
});

describe("Worker's drain clears the lists of the emails it touches", () => {
  it("clears a new Worker's own, and no one else's", async () => {
    await cached("lee-new@lists.test", "bystander@lists.test");

    await added({ email: " Lee-New@Lists.TEST" });

    expect(await fetchedAt("lee-new@lists.test")).toEqual(cleared);
    expect(await fetchedAt("bystander@lists.test")).toEqual(fetched);
  });

  it("clears the Owner of a new Worker's Account", async () => {
    await cached(acme.ownerEmail, brightside.ownerEmail);

    await added({ accountId: acme.id });

    expect(await fetchedAt(acme.ownerEmail)).toEqual(cleared);
    expect(await fetchedAt(brightside.ownerEmail)).toEqual(fetched);
  });

  it("clears the Account members of a new Worker's Account, its Workforce managers among them, as the Copy knows them", async () => {
    const wendy = "wendycole@recipher.co.uk";
    await cached(wendy, "paulagrant@recipher.co.uk");

    await added({ accountId: brightside.id });
    expect(await fetchedAt(wendy)).toEqual(fetched);

    await added({ accountId: acme.id });
    expect(await fetchedAt(wendy)).toEqual(cleared);
    expect(await fetchedAt("paulagrant@recipher.co.uk")).toEqual(cleared);
  });

  it("clears the acting User's own, though the Copy knows no Owner of the Account", async () => {
    const tom = { id: "auth0|tom", name: "Tom", email: " Tom@Lists.TEST " };
    const asTom = createWorkerData(db, tom, memoryPublisher(), writer);
    await db
      .updateTable("accountCopies")
      .set({ ownerEmail: null })
      .where("id", "=", brightside.id)
      .execute();
    await cached("tom@lists.test");

    try {
      const result = await asTom.addWorker(input({ accountId: brightside.id }));
      if (!result.ok) throw new Error(result.failure);

      expect(await fetchedAt("tom@lists.test")).toEqual(cleared);
    } finally {
      await db
        .updateTable("accountCopies")
        .set({ ownerEmail: brightside.ownerEmail })
        .where("id", "=", brightside.id)
        .execute();
    }
  });

  it("clears the acting User's own on a change of Country, which may leave their coverage", async () => {
    const { id, input: worker } = await added();
    await cached(alice.email, "bystander@lists.test");

    await data.editWorker(id, { ...worker, country: "FR" });

    expect(await fetchedAt(alice.email)).toEqual(cleared);
    expect(await fetchedAt("bystander@lists.test")).toEqual(fetched);
  });

  it("clears the Owners of the Worker's Account before and after when it moves", async () => {
    const worker = await added({ accountId: acme.id });
    await cached(acme.ownerEmail, brightside.ownerEmail);

    await data.editWorker(worker.id, {
      ...worker.input,
      accountId: brightside.id,
    });

    expect(await fetchedAt(acme.ownerEmail)).toEqual(cleared);
    expect(await fetchedAt(brightside.ownerEmail)).toEqual(cleared);
  });

  it("clears the old and new emails’ on an Email change", async () => {
    const worker = await added();
    await cached(worker.input.email, "lee-moved@lists.test");

    await moveWorkerEmail(db, memoryPublisher(), writer, {
      from: worker.input.email,
      to: "lee-moved@lists.test",
    });

    expect(await fetchedAt(worker.input.email)).toEqual(cleared);
    expect(await fetchedAt("lee-moved@lists.test")).toEqual(cleared);
  });

  it("clears nothing when FGA doesn't take the tuples, leaving them for the next drain", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const worker = input({ accountId: acme.id });
    writer.failing = true;
    await cached(worker.email, acme.ownerEmail);

    await data.addWorker(worker);
    expect(await fetchedAt(worker.email)).toEqual(fetched);
    expect(await fetchedAt(acme.ownerEmail)).toEqual(fetched);

    writer.failing = false;
    await drainTupleOutbox(db, writer, workerTuples);
    expect(await fetchedAt(worker.email)).toEqual(cleared);
    expect(await fetchedAt(acme.ownerEmail)).toEqual(cleared);
    expect(error).toHaveBeenCalledWith(
      "Couldn't write the tuple outbox to FGA after a write; the sweep will.",
      expect.objectContaining({ name: "FgaWriteFailed" }),
    );
  });
});

describe("the Workers a User may see", () => {
  it("are all for an Administrator", async () => {
    const asker = fakeAsker({ "platform:poc": ["administrator"] });

    expect(await data.viewableWorkers(asker)).toBe("all");
  });

  it("are the ids FGA lists for anyone else", async () => {
    const asker = fakeAsker({ [`worker:${sanne.id}`]: ["can_view"] });

    expect(await data.viewableWorkers(asker)).toEqual([sanne.id]);
  });
});

describe("searching the Workers a User may see", () => {
  const visible = acmeWorkers.map((worker) => worker.id);

  it("lists only those ids, counting and paging only them", async () => {
    const page = await data.searchWorkers("", { visible, size: 1, page: 2 });

    expect(page.workers.map((worker) => worker.id)).toHaveLength(1);
    expect(visible).toContain(page.workers[0]!.id);
    expect(page.pages).toBe(acmeWorkers.length);
  });

  it("still searches and filters Archived Workers among them", async () => {
    const worker = await added({ name: "Lists Archived", accountId: acme.id });
    await data.archiveWorker(worker.id);
    const mine = [...visible, worker.id];

    expect(
      (await data.searchWorkers(sanne.name, { visible: mine })).workers.map(
        (each) => each.id,
      ),
    ).toEqual([sanne.id]);
    expect(
      (
        await data.searchWorkers("", { visible: mine, archived: true })
      ).workers.map((each) => each.id),
    ).toEqual([worker.id]);
  });

  it("lists nothing, on one page, for no ids", async () => {
    expect(await data.searchWorkers("", { visible: [] })).toEqual({
      workers: [],
      page: 1,
      pages: 1,
      total: 0,
    });
  });

  it("lists every Worker for all", async () => {
    const all = await data.searchWorkers("", { visible: "all", size: 100 });

    expect(all.workers.length).toBeGreaterThan(acmeWorkers.length);
  });
});

describe("filtering the Workers a User may see", () => {
  const all = { visible: "all" as const, size: 100 };
  const seededIn = (accountId: string | null) =>
    workers.filter((worker) => worker.accountId === accountId);

  it("lists only an Account's Workers, by its id, with their exact total", async () => {
    const dunmore = account("Dunmore Estates");
    const found = await data.searchWorkers("", { ...all, account: dunmore.id });

    expect(found.total).toBe(seededIn(dunmore.id).length);
    expect(found.workers.map(({ id }) => id).sort()).toEqual(
      seededIn(dunmore.id)
        .map(({ id }) => id)
        .sort(),
    );
  });

  it("lists only the Unallocated for no Account", async () => {
    const found = await data.searchWorkers("", { ...all, account: null });

    expect(found.workers.every(({ accountId }) => accountId === null)).toBe(
      true,
    );
    expect(found.workers.map(({ id }) => id)).toEqual(
      expect.arrayContaining(seededIn(null).map(({ id }) => id)),
    );
  });

  it("lists only a Country's, and only those with a status, together with the rest", async () => {
    const iceland = await data.searchWorkers("", { ...all, country: "IS" });
    expect(iceland.workers.map(({ name }) => name).sort()).toEqual(
      workers
        .filter(({ country }) => country === "IS")
        .map(({ name }) => name)
        .sort(),
    );

    const onLeave = await data.searchWorkers("", {
      ...all,
      country: "IS",
      status: "On leave",
      account: null,
    });
    expect(onLeave.workers.map(({ name }) => name)).toEqual(["Jón Einarsson"]);
    expect(onLeave.total).toBe(1);
  });
});

describe("searching Workers as a User", () => {
  const dunmore = account("Dunmore Estates");
  const dunmoreWorkers = workers.filter(
    (worker) => worker.accountId === dunmore.id,
  );
  const administrator = fakeAsker(administratorGrants());
  const owner = fakeAsker({
    [`account:${dunmore.id}`]: ["can_view", "can_view_workers"],
    ...Object.fromEntries(
      dunmoreWorkers.map(({ id }) => [`worker:${id}`, ["can_view"]]),
    ),
  });
  const themself = fakeAsker({
    [`worker:${dunmoreWorkers[0]!.id}`]: ["can_view"],
  });

  it("covers every Worker for an Administrator, and only those visible for anyone else", async () => {
    expect(await data.searchWorkersAs(administrator, "")).toMatchObject({
      ok: true,
      value: { covers: "all" },
    });
    expect(await data.searchWorkersAs(owner, "")).toMatchObject({
      ok: true,
      value: { covers: "visible", total: dunmoreWorkers.length },
    });
    expect(
      await data.searchWorkersAs(themself, "", { account: null }),
    ).toMatchObject({ ok: true, value: { covers: "visible", total: 0 } });
  });

  it("covers an Account, filtered by its id, for a User who may view its Workers", async () => {
    expect(
      await data.searchWorkersAs(owner, "", { account: dunmore.id }),
    ).toMatchObject({
      ok: true,
      value: { covers: "account", total: dunmoreWorkers.length },
    });
  });

  it("won't filter by an Account whose Workers the User may not all view, though they see one of them, nor by one that doesn't exist", async () => {
    const hidden = { ok: false, failure: "accountWorkersHidden" };
    expect(
      await data.searchWorkersAs(themself, "", { account: dunmore.id }),
    ).toEqual(hidden);
    expect(await data.searchWorkersAs(owner, "", { account: acme.id })).toEqual(
      hidden,
    );
    expect(
      await data.searchWorkersAs(owner, "", { account: "no-such-account" }),
    ).toEqual(hidden);
  });
});
