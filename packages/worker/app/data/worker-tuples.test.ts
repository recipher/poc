// @vitest-environment node
import { accounts } from "@poc/account/seed";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { drainTupleOutbox } from "@poc/fga/server";
import { fakeWriter } from "@poc/fga/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { workerTuples } from "./worker-tuples.server.ts";
import type { WorkerInput } from "./worker-input.server.ts";
import { createWorkerData, moveWorkerEmail } from "./workers.server.ts";

// Its own database, so the tuple outbox here is this file's alone.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const writer = fakeWriter();
const data = createWorkerData(db, alice, memoryPublisher(), writer);

const accountId = (name: string) =>
  accounts.find((account) => account.name === name)!.id;
const dunmore = accountId("Dunmore Estates");
const acme = accountId("Acme Construction");

let n = 0;
/** A new Worker's input, with an email of its own. */
function input(fields: Partial<WorkerInput> = {}): WorkerInput {
  n += 1;
  return {
    name: "Mia Novak",
    role: "Painter",
    location: "York",
    status: "Active",
    country: "GB",
    region: null,
    email: `mia${n}@novak.test`,
    startDate: "2026-02-02",
    accountId: dunmore,
    ...fields,
  };
}

async function added(fields: Partial<WorkerInput> = {}) {
  const worker = input(fields);
  const result = await data.addWorker(worker);
  if (!result.ok) throw new Error(result.failure);
  return { id: result.value.id, input: worker };
}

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
const member = (email: string) => ({
  user: `user:${email}`,
  relation: "member",
  object: "app:worker",
});

const coveredBy = (id: string, code: string) => ({
  user: `coverage:${code}`,
  relation: "coverage",
  object: `worker:${id}`,
});

const outbox = () => db.selectFrom("tupleOutbox").select("recordId").execute();

beforeEach(async () => {
  // What the seed left, written before each test, so each sees only its own.
  await drainTupleOutbox(db, writer, workerTuples);
  writer.clear();
  writer.failing = false;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Worker's writes write its tuples", () => {
  it("writes a new Worker's platform, owner, account and Country, and its Owner's membership", async () => {
    const { id, input: mia } = await added();

    expect(writer.written).toEqual(
      expect.arrayContaining([
        platform(id),
        ownerOf(id, mia.email),
        accountOf(id, dunmore),
        coveredBy(id, "GB"),
        member(mia.email),
      ]),
    );
    expect(writer.written).toHaveLength(5);
    expect(writer.deleted).toEqual([]);
    expect(await outbox()).toEqual([]);
  });

  it("links a new Worker with a Region to its Country and its Region", async () => {
    const { id } = await added({ region: "GB-SCT" });

    expect(writer.written).toEqual(
      expect.arrayContaining([coveredBy(id, "GB"), coveredBy(id, "GB-SCT")]),
    );
  });

  it("writes no account for a Worker without one", async () => {
    const { id, input: mia } = await added({ accountId: null });

    expect(writer.written).toEqual(
      expect.arrayContaining([
        platform(id),
        ownerOf(id, mia.email),
        coveredBy(id, "GB"),
        member(mia.email),
      ]),
    );
    expect(writer.written).toHaveLength(4);
  });

  it("knows an Owner by their lowercased, trimmed email", async () => {
    const { id } = await added({ email: " Ada.Byron@Example.COM" });

    expect(writer.written).toContainEqual(ownerOf(id, "ada.byron@example.com"));
    expect(writer.written).toContainEqual(member("ada.byron@example.com"));
  });

  it("moves the owner on an Owner change, and the old Owner's membership with their last Worker", async () => {
    const { id, input: mia } = await added();
    writer.clear();

    await data.editWorker(id, { ...mia, email: "ola@berg.test" });

    expect(writer.written).toEqual(
      expect.arrayContaining([
        ownerOf(id, "ola@berg.test"),
        member("ola@berg.test"),
      ]),
    );
    expect(writer.deleted).toEqual(
      expect.arrayContaining([ownerOf(id, mia.email), member(mia.email)]),
    );
    expect(writer.deleted).toHaveLength(2);
  });

  it("moves the account on an Account change", async () => {
    const { id, input: mia } = await added();
    writer.clear();

    await data.editWorker(id, { ...mia, accountId: acme });

    expect(writer.written).toContainEqual(accountOf(id, acme));
    expect(writer.written).toContainEqual(member(mia.email));
    expect(writer.deleted).toEqual([accountOf(id, dunmore)]);
  });

  it("deletes the account when the Account is cleared", async () => {
    const { id, input: mia } = await added();
    writer.clear();

    await data.editWorker(id, { ...mia, accountId: null });

    expect(writer.written).not.toContainEqual(
      expect.objectContaining({ relation: "account" }),
    );
    expect(writer.deleted).toEqual([accountOf(id, dunmore)]);
  });

  it("moves the links to the new Country and Region when both change", async () => {
    const { id, input: mia } = await added({ region: "GB-SCT" });
    writer.clear();

    await data.editWorker(id, { ...mia, country: "NL", region: "NL-UT" });

    expect(writer.written).toEqual(
      expect.arrayContaining([coveredBy(id, "NL"), coveredBy(id, "NL-UT")]),
    );
    expect(writer.deleted).toHaveLength(2);
    expect(writer.deleted).toEqual(
      expect.arrayContaining([coveredBy(id, "GB"), coveredBy(id, "GB-SCT")]),
    );
  });

  it("moves the Region's link alone when only the Region changes", async () => {
    const { id, input: mia } = await added({ region: "GB-SCT" });
    writer.clear();

    await data.editWorker(id, { ...mia, region: "GB-WLS" });

    expect(writer.written).toContainEqual(coveredBy(id, "GB-WLS"));
    expect(writer.deleted).toEqual([coveredBy(id, "GB-SCT")]);
  });

  it("adds the Region's link when a Worker gains one, and deletes it when it's cleared", async () => {
    const { id, input: mia } = await added();
    writer.clear();

    await data.editWorker(id, { ...mia, region: "GB-SCT" });
    expect(writer.written).toContainEqual(coveredBy(id, "GB-SCT"));
    expect(writer.deleted).toEqual([]);
    writer.clear();

    await data.editWorker(id, { ...mia, region: null });
    expect(writer.written).toContainEqual(coveredBy(id, "GB"));
    expect(writer.deleted).toEqual([coveredBy(id, "GB-SCT")]);
  });

  it("drains a row whose states name no Country, as one from before they did", async () => {
    const { id, input: mia } = await added({ region: "GB-SCT" });
    writer.clear();
    await owner
      .insertInto("tupleOutbox")
      .values({
        recordId: id,
        before: null,
        after: JSON.stringify({ email: mia.email, accountId: dunmore }),
      })
      .execute();

    await drainTupleOutbox(db, writer, workerTuples);

    expect(writer.written).toEqual(
      expect.arrayContaining([coveredBy(id, "GB"), coveredBy(id, "GB-SCT")]),
    );
    expect(writer.deleted).toEqual([]);
  });

  it("writes nothing for an edit that leaves the Owner, Account, Country and Region alone", async () => {
    const { id, input: mia } = await added();
    writer.clear();

    await data.editWorker(id, { ...mia, role: "Decorator" });

    expect(writer.written).toEqual([]);
    expect(writer.deleted).toEqual([]);
  });

  it("writes nothing on Archive and restore", async () => {
    const { id } = await added();
    writer.clear();

    await data.archiveWorker(id);
    await data.restoreWorker(id);

    expect(writer.written).toEqual([]);
    expect(writer.deleted).toEqual([]);
  });

  it("moves the owner and membership on an Email change", async () => {
    const { id, input: mia } = await added();
    writer.clear();

    await moveWorkerEmail(db, memoryPublisher(), writer, {
      from: mia.email,
      to: "mia@new.test",
    });

    expect(writer.written).toEqual(
      expect.arrayContaining([
        ownerOf(id, "mia@new.test"),
        member("mia@new.test"),
      ]),
    );
    expect(writer.deleted).toEqual(
      expect.arrayContaining([ownerOf(id, mia.email), member(mia.email)]),
    );
  });

  it("keeps an Owner's membership while they still own a Worker, Archived included", async () => {
    const { id, input: mia } = await added();
    await data.archiveWorker(id);
    writer.failing = true;
    // Away and back while FGA is down: both rows wait in the outbox.
    await owner
      .updateTable("workers")
      .set({ email: "away@novak.test" })
      .where("id", "=", id)
      .execute();
    await owner
      .updateTable("workers")
      .set({ email: mia.email })
      .where("id", "=", id)
      .execute();
    writer.failing = false;

    await drainTupleOutbox(db, writer, workerTuples);

    expect(writer.written).toContainEqual(member(mia.email));
    expect(writer.written).toContainEqual(ownerOf(id, mia.email));
    expect(writer.deleted).toEqual(
      expect.arrayContaining([
        ownerOf(id, "away@novak.test"),
        member("away@novak.test"),
      ]),
    );
    expect(writer.deleted).not.toContainEqual(member(mia.email));
  });

  it("still saves when the drain fails, leaving the outbox for the sweep", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    writer.failing = true;

    const { id, input: mia } = await added();

    expect(await data.findWorker(id)).toMatchObject({ email: mia.email });
    expect(error).toHaveBeenCalled();
    expect(await outbox()).toEqual([{ recordId: id }]);

    writer.failing = false;
    await drainTupleOutbox(db, writer, workerTuples);
    expect(writer.written).toContainEqual(ownerOf(id, mia.email));
    expect(await outbox()).toEqual([]);
  });

  it("holds a drain for an email until the one before it has heard from FGA", async () => {
    const { id, input: mia } = await added();
    let answer: (() => void) | undefined;
    const first = fakeWriter();
    const slow = {
      async write(changes: Parameters<typeof first.write>[0]) {
        await new Promise<void>((resolve) => (answer = resolve));
        await first.write(changes);
      },
    };
    await owner
      .updateTable("workers")
      .set({ accountId: acme })
      .where("id", "=", id)
      .execute();
    const draining = drainTupleOutbox(db, slow, workerTuples);
    await vi.waitFor(() => expect(answer).toBeDefined());
    await owner
      .updateTable("workers")
      .set({ accountId: dunmore })
      .where("id", "=", id)
      .execute();
    const second = fakeWriter();

    const next = drainTupleOutbox(db, second, workerTuples);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(second.written).toEqual([]);
    answer!();
    await draining;
    await next;

    expect(first.written).toContainEqual(member(mia.email));
    expect(second.written).toContainEqual(member(mia.email));
    expect(second.written).toContainEqual(accountOf(id, dunmore));
  });

  it("rewrites today's state from a stale row", async () => {
    const { id, input: mia } = await added();
    await data.editWorker(id, { ...mia, accountId: acme });
    writer.clear();
    // A row as an old change left it, drained again.
    await owner
      .insertInto("tupleOutbox")
      .values({
        recordId: id,
        before: null,
        after: JSON.stringify({ email: mia.email, accountId: dunmore }),
      })
      .execute();

    await drainTupleOutbox(db, writer, workerTuples);

    expect(writer.written).toContainEqual(accountOf(id, acme));
    expect(writer.deleted).toEqual([accountOf(id, dunmore)]);
  });
});
