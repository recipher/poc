// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  AccountEvent,
  Event,
  WorkerDetailType,
  WorkerEvent,
  WorkerRecord,
} from "@poc/events";
import { memoryNudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive as receiveNudging } from "./receive.server.ts";

const db = await testDb<DB>();

/** `receive`, for the tests that don't look at its Nudges. */
const receive = (db: Kysely<DB>, event: Event) =>
  receiveNudging(db, event, memoryNudger());

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

const mia: WorkerRecord = {
  id: "01KH00000000000000000000W1",
  name: "Mia Novak",
  role: "Painter",
  location: "York",
  status: "Active",
  email: "mia.novak@example.com",
  country: "GB",
  startDate: "2026-02-02",
  accountId: "01KH00000000000000000000A1",
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

let events = 0;
function event(
  detailType: WorkerDetailType,
  worker: Partial<WorkerRecord> = {},
): WorkerEvent {
  events += 1;
  return {
    source: "poc.worker",
    detailType,
    detail: {
      id: `01KH0000000000000000000E${String(events).padStart(2, "0")}`,
      by,
      worker: { ...mia, ...worker },
    },
  };
}

const copyOf = (id: string) =>
  db
    .selectFrom("workerCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

describe("receiving Worker's Events into Account's Copy", () => {
  it("adds a Worker it hasn't seen", async () => {
    await receive(db, event("Worker added"));

    expect(await copyOf(mia.id)).toEqual({
      id: mia.id,
      name: "Mia Novak",
      role: "Painter",
      status: "Active",
      country: "GB",
      accountId: "01KH00000000000000000000A1",
      archived: false,
      version: 1,
    });
  });

  it("applies a change with a higher version", async () => {
    const id = "01KH00000000000000000000W2";
    await receive(db, event("Worker added", { id }));

    await receive(
      db,
      event("Worker changed", {
        id,
        name: "Mia Novak-Hart",
        role: "Plasterer",
        status: "On leave",
        country: "FR",
        version: 2,
      }),
    );

    expect(await copyOf(id)).toEqual({
      id,
      name: "Mia Novak-Hart",
      role: "Plasterer",
      status: "On leave",
      country: "FR",
      accountId: "01KH00000000000000000000A1",
      archived: false,
      version: 2,
    });
  });

  it("changes nothing for a duplicate of the version it holds", async () => {
    const id = "01KH00000000000000000000W3";
    await receive(db, event("Worker changed", { id, version: 3 }));

    await receive(
      db,
      event("Worker changed", { id, name: "Someone else", version: 3 }),
    );

    expect(await copyOf(id)).toMatchObject({ name: "Mia Novak", version: 3 });
  });

  it("changes nothing for an older version arriving late", async () => {
    const id = "01KH00000000000000000000W4";
    await receive(
      db,
      event("Worker changed", { id, name: "Mia Two", version: 2 }),
    );

    await receive(db, event("Worker added", { id, version: 1 }));

    expect(await copyOf(id)).toMatchObject({ name: "Mia Two", version: 2 });
  });

  it("adds a Worker whose change arrives before they were added", async () => {
    const id = "01KH00000000000000000000W5";

    await receive(
      db,
      event("Worker changed", { id, name: "Mia Renamed", version: 2 }),
    );

    expect(await copyOf(id)).toEqual({
      id,
      name: "Mia Renamed",
      role: "Painter",
      status: "Active",
      country: "GB",
      accountId: "01KH00000000000000000000A1",
      archived: false,
      version: 2,
    });
  });

  it("keeps an Archived Worker, marked Archived, and restores them", async () => {
    const id = "01KH00000000000000000000W6";
    await receive(db, event("Worker added", { id }));

    await receive(
      db,
      event("Worker archived", { id, archived: true, version: 2 }),
    );
    expect(await copyOf(id)).toMatchObject({ archived: true, version: 2 });

    await receive(
      db,
      event("Worker restored", { id, archived: false, version: 3 }),
    );
    expect(await copyOf(id)).toMatchObject({ archived: false, version: 3 });
  });

  it("moves a Worker from one Account to another, and to none", async () => {
    const id = "01KH00000000000000000000W7";
    await receive(
      db,
      event("Worker added", { id, accountId: "01KH00000000000000000000A1" }),
    );

    await receive(
      db,
      event("Worker changed", {
        id,
        accountId: "01KH00000000000000000000A2",
        version: 2,
      }),
    );
    expect(await copyOf(id)).toMatchObject({
      accountId: "01KH00000000000000000000A2",
      version: 2,
    });

    await receive(
      db,
      event("Worker changed", { id, accountId: null, version: 3 }),
    );
    expect(await copyOf(id)).toMatchObject({ accountId: null, version: 3 });
  });

  it("ignores Account's own Events", async () => {
    const before = await db.selectFrom("workerCopies").selectAll().execute();
    const accountEvent: AccountEvent = {
      source: "poc.account",
      detailType: "Account added",
      detail: {
        id: "01KH0000000000000000000EA1",
        by,
        account: {
          id: "01KH00000000000000000000W8",
          name: "Acme Construction",
          ownerEmail: "priyashah@recipher.co.uk",
          country: "GB",
          plan: "Team",
          status: "Active",
          customerSince: "2021-03-14",
          seats: 3,
          archived: false,
          version: 1,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: by,
        },
      },
    };

    const nudged = memoryNudger();

    await receiveNudging(db, accountEvent, nudged);

    expect(await db.selectFrom("workerCopies").selectAll().execute()).toEqual(
      before,
    );
    expect(nudged.nudged).toEqual([]);
  });
});

describe("nudging Account's pages once its Copy has changed", () => {
  it("sends exactly one worker Nudge, with the Worker's id, on Account's topic when the Copy changes", async () => {
    const id = "01KH00000000000000000000N1";
    const nudged = memoryNudger();

    await receiveNudging(db, event("Worker added", { id }), nudged);

    expect(nudged.nudged).toEqual([
      { app: "account", nudge: { kind: "worker", id } },
    ]);
  });

  it("sends one for each change to the Copy", async () => {
    const id = "01KH00000000000000000000N4";
    await receive(db, event("Worker added", { id }));
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      event("Worker changed", { id, name: "Mia Two", version: 2 }),
      nudged,
    );

    expect(nudged.nudged).toEqual([
      { app: "account", nudge: { kind: "worker", id } },
    ]);
  });

  it("sends none for a duplicate or stale Event", async () => {
    const id = "01KH00000000000000000000N2";
    await receive(db, event("Worker changed", { id, version: 2 }));
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      event("Worker changed", { id, version: 2 }),
      nudged,
    );
    await receiveNudging(db, event("Worker added", { id, version: 1 }), nudged);

    expect(nudged.nudged).toEqual([]);
  });

  it("still updates the Copy, and doesn't throw, when the Nudge fails", async () => {
    const id = "01KH00000000000000000000N3";
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await receiveNudging(
      db,
      event("Worker added", { id, name: "Mia Unnudged" }),
      memoryNudger({ throws: new Error("IoT is down") }),
    );

    expect(await copyOf(id)).toMatchObject({ name: "Mia Unnudged" });
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});
