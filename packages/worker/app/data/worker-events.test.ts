import { accounts } from "@poc/account/seed";
import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import { workers as seeded } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import type { WorkerInput } from "./worker-input.server.ts";
import { createWorkerData } from "./workers.server.ts";

// Its own database, so the Events and versions here are the only ones.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const user = { ...alice, nickname: "Al" };

/** The factory as the User, publishing to memory. */
function writer() {
  const publisher = memoryPublisher();
  return {
    data: createWorkerData(db, user, publisher, fakeWriter()),
    publisher,
  };
}

const outbox = () => db.selectFrom("outbox").select("id").execute();

const accountId = (name: string) =>
  accounts.find((account) => account.name === name)!.id;

const mia: WorkerInput = {
  name: "Mia Novak",
  role: "Painter",
  location: "York",
  status: "Active",
  country: "GB",
  region: null,
  email: "mia.novak@example.com",
  startDate: "2026-02-02",
  serviceDate: null,
  leavingDate: null,
  accountId: accountId("Dunmore Estates"),
  payGroupId: null,
};

const byName = (name: string) => {
  const { id, ...input } = seeded.find((worker) => worker.name === name)!;
  // None of the seeded Workers has a Pay group.
  return { id, input: { ...input, payGroupId: null } };
};

/**
 * An Event's detail, as the User's write announced it, with the changed
 * fields' `before`, if any.
 */
const announced = (worker: object, before?: object) => ({
  id: expect.stringMatching(/^[0-9A-Z]{26}$/),
  by: alice,
  worker: {
    ...worker,
    updatedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
    updatedBy: alice,
  },
  ...(before && { before }),
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Worker's writes announce Events", () => {
  it("announces an added Worker at version 1, with its Account", async () => {
    const { data, publisher } = writer();

    const added = await data.addWorker(mia);

    const { id } = (added as { value: { id: string } }).value;
    expect(publisher.published).toEqual([
      {
        source: "poc.worker",
        detailType: "Worker added",
        detail: announced({ id, ...mia, archived: false, version: 1 }),
      },
    ]);
    expect(publisher.published[0]!.detail).not.toHaveProperty("before");
    expect(await outbox()).toEqual([]);
  });

  it("announces an edit, with the whole Worker, its next version and what the changed fields were", async () => {
    const { data, publisher } = writer();
    const { id, input: was } = byName("Sanne Visser");
    const input = { ...mia, email: "sanne.novak@example.com", accountId: null };

    await data.editWorker(id, input);

    expect(publisher.published).toEqual([
      {
        source: "poc.worker",
        detailType: "Worker changed",
        detail: announced(
          { id, ...input, archived: false, version: 2 },
          {
            name: "Sanne Visser",
            role: "Site supervisor",
            location: "Utrecht",
            country: "NL",
            region: "NL-UT",
            email: "sannevisser@recipher.co.uk",
            startDate: "2021-03-15",
            accountId: was.accountId,
          },
        ),
      },
    ]);
    const { changes } = await data.listChanges(id);
    expect(publisher.published[0]!.detail).toHaveProperty(
      "before",
      changes[0]!.before,
    );
    expect(await outbox()).toEqual([]);
  });

  it("announces a changed Leaving date as an ordinary change, with what it was", async () => {
    const { data, publisher } = writer();
    const { id, input } = byName("Kenji Watanabe");

    await data.editWorker(id, { ...input, leavingDate: "2027-06-30" });

    expect(publisher.published).toEqual([
      {
        source: "poc.worker",
        detailType: "Worker changed",
        detail: announced(
          {
            id,
            ...input,
            leavingDate: "2027-06-30",
            archived: false,
            version: 2,
          },
          { leavingDate: "2027-03-31" },
        ),
      },
    ]);
  });

  it("announces a changed Service date as an ordinary change, with what it was, and Archiving with it still there", async () => {
    const { data, publisher } = writer();
    const { id, input } = byName("Esther Maetala");

    await data.editWorker(id, { ...input, serviceDate: "2001-03-01" });
    await data.archiveWorker(id);

    const worker = { id, ...input, serviceDate: "2001-03-01" };
    expect(publisher.published).toEqual([
      {
        source: "poc.worker",
        detailType: "Worker changed",
        detail: announced(
          { ...worker, archived: false, version: 2 },
          { serviceDate: null },
        ),
      },
      {
        source: "poc.worker",
        detailType: "Worker archived",
        detail: announced(
          { ...worker, archived: true, version: 3 },
          { archived: false },
        ),
      },
    ]);
  });

  it("announces Archiving, then restoring, each with the next version and what it was", async () => {
    const { data, publisher } = writer();
    const { id, input } = byName("Luka Kovačević");

    await data.archiveWorker(id);
    await data.restoreWorker(id);

    expect(publisher.published).toEqual([
      {
        source: "poc.worker",
        detailType: "Worker archived",
        detail: announced(
          { id, ...input, archived: true, version: 2 },
          { archived: false },
        ),
      },
      {
        source: "poc.worker",
        detailType: "Worker restored",
        detail: announced(
          { id, ...input, archived: false, version: 3 },
          { archived: true },
        ),
      },
    ]);
    expect(await outbox()).toEqual([]);
  });

  it("announces nothing, and keeps the version, when nothing changes", async () => {
    const { data, publisher } = writer();
    const { id, input } = byName("Lotte Peeters");

    await data.editWorker(id, input);
    await data.restoreWorker(id);
    await data.archiveWorker(id);
    publisher.published.length = 0;
    await data.archiveWorker(id);
    await data.editWorker(id, { ...input, name: "Lotte Janssens" });
    await data.editWorker("01KH00000000000000000000AA", input);
    await data.restoreWorker("01KH00000000000000000000AA");

    expect(publisher.published).toEqual([]);
    expect(
      await db
        .selectFrom("workers")
        .select("version")
        .where("id", "=", id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ version: 2 });
  });

  it("announces nothing for a write that fails", async () => {
    const { data, publisher } = writer();
    const { id, input } = byName("Tendai Moyo");
    const taken = byName("Mariana Quispe").input.email;
    const unknownAccount = "01KH00000000000000000000AC";

    expect(await data.addWorker({ ...mia, email: taken })).toEqual({
      ok: false,
      failure: "emailTaken",
    });
    expect(await data.editWorker(id, { ...input, email: taken })).toEqual({
      ok: false,
      failure: "emailTaken",
    });
    expect(
      await data.addWorker({
        ...mia,
        email: "new@example.com",
        accountId: unknownAccount,
      }),
    ).toEqual({ ok: false, failure: "accountUnavailable" });
    expect(
      await data.editWorker(id, { ...input, accountId: unknownAccount }),
    ).toEqual({ ok: false, failure: "accountUnavailable" });

    expect(publisher.published).toEqual([]);
    expect(await outbox()).toEqual([]);
  });

  it("still saves when publishing fails, keeping the Event in the outbox", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const data = createWorkerData(
      db,
      user,
      memoryPublisher({ throws: new Error("no network") }),
      fakeWriter(),
    );
    const { id, input } = byName("Íñigo Fernández");
    const edited = { ...input, role: "Foreman" };

    const result = await data.editWorker(id, edited);

    expect(result).toMatchObject({ ok: true, value: { id, ...edited } });
    expect(await data.findWorker(id)).toMatchObject(edited);
    expect(await outbox()).toHaveLength(1);
    expect(error).toHaveBeenCalled();

    // The next write's drain publishes it too, older first.
    const { data: next, publisher } = writer();
    await next.archiveWorker(byName("Andrés Paredes").id);
    expect(publisher.published.map((event) => event.detailType)).toEqual([
      "Worker changed",
      "Worker archived",
    ]);
    expect(await outbox()).toEqual([]);
  });
});
