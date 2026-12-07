// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  Event,
  AccountDetailType,
  AccountEvent,
  AccountRecord,
  WorkerEvent,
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

const acme: AccountRecord = {
  id: "01KH00000000000000000000A1",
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
};

let events = 0;
function event(
  detailType: AccountDetailType,
  account: Partial<AccountRecord> = {},
): AccountEvent {
  events += 1;
  return {
    source: "poc.account",
    detailType,
    detail: {
      id: `01KH0000000000000000000E${String(events).padStart(2, "0")}`,
      by,
      account: { ...acme, ...account },
    },
  };
}

const copyOf = (id: string) =>
  db
    .selectFrom("accountCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

describe("receiving Account's Events into Worker's Copy", () => {
  it("adds an Account it hasn't seen", async () => {
    await receive(db, event("Account added"));

    expect(await copyOf(acme.id)).toEqual({
      id: acme.id,
      name: "Acme Construction",
      country: "GB",
      archived: false,
      version: 1,
    });
  });

  it("applies a higher version", async () => {
    const id = "01KH00000000000000000000A2";
    await receive(db, event("Account added", { id }));

    await receive(
      db,
      event("Account changed", {
        id,
        name: "Acme Demolition",
        country: "FR",
        version: 2,
      }),
    );

    expect(await copyOf(id)).toEqual({
      id,
      name: "Acme Demolition",
      country: "FR",
      archived: false,
      version: 2,
    });
  });

  it("changes nothing for a duplicate of the version it holds", async () => {
    const id = "01KH00000000000000000000A3";
    await receive(db, event("Account changed", { id, version: 3 }));

    await receive(
      db,
      event("Account changed", { id, name: "Something else", version: 3 }),
    );

    expect(await copyOf(id)).toMatchObject({
      name: "Acme Construction",
      version: 3,
    });
  });

  it("changes nothing for an older version arriving late", async () => {
    const id = "01KH00000000000000000000A4";
    await receive(
      db,
      event("Account changed", { id, name: "Acme Two", version: 2 }),
    );

    await receive(db, event("Account added", { id, version: 1 }));

    expect(await copyOf(id)).toMatchObject({ name: "Acme Two", version: 2 });
  });

  it("adds an Account whose change arrives before it was added", async () => {
    const id = "01KH00000000000000000000A5";

    await receive(
      db,
      event("Account changed", { id, name: "Acme Renamed", version: 2 }),
    );

    expect(await copyOf(id)).toEqual({
      id,
      name: "Acme Renamed",
      country: "GB",
      archived: false,
      version: 2,
    });
  });

  it("keeps an Archived Account, marked Archived, and restores it", async () => {
    const id = "01KH00000000000000000000A6";
    await receive(db, event("Account added", { id }));

    await receive(
      db,
      event("Account archived", { id, archived: true, version: 2 }),
    );
    expect(await copyOf(id)).toMatchObject({ archived: true, version: 2 });

    await receive(
      db,
      event("Account restored", { id, archived: false, version: 3 }),
    );
    expect(await copyOf(id)).toMatchObject({ archived: false, version: 3 });
  });

  it("ignores Worker's own Events", async () => {
    const before = await db.selectFrom("accountCopies").selectAll().execute();
    const workerEvent: WorkerEvent = {
      source: "poc.worker",
      detailType: "Worker added",
      detail: {
        id: "01KH0000000000000000000EW1",
        by,
        worker: {
          id: "01KH00000000000000000000A7",
          name: "Mia Novak",
          role: "Painter",
          location: "York",
          status: "Active",
          email: "mia.novak@example.com",
          country: "GB",
          startDate: "2026-02-02",
          accountId: null,
          archived: false,
          version: 1,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: by,
        },
      },
    };

    const nudged = memoryNudger();

    await receiveNudging(db, workerEvent, nudged);

    expect(await db.selectFrom("accountCopies").selectAll().execute()).toEqual(
      before,
    );
    expect(nudged.nudged).toEqual([]);
  });
});

describe("nudging Worker's pages once its Copy has changed", () => {
  it("sends one account Nudge on Worker's topic for each change to the Copy", async () => {
    const id = "01KH00000000000000000000N1";
    const nudged = memoryNudger();

    await receiveNudging(db, event("Account added", { id }), nudged);
    await receiveNudging(
      db,
      event("Account changed", { id, name: "Acme Two", version: 2 }),
      nudged,
    );

    expect(nudged.nudged).toEqual([
      { app: "worker", nudge: { kind: "account", id } },
      { app: "worker", nudge: { kind: "account", id } },
    ]);
  });

  it("sends none for a duplicate or stale Event", async () => {
    const id = "01KH00000000000000000000N2";
    await receive(db, event("Account changed", { id, version: 2 }));
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      event("Account changed", { id, version: 2 }),
      nudged,
    );
    await receiveNudging(
      db,
      event("Account added", { id, version: 1 }),
      nudged,
    );

    expect(nudged.nudged).toEqual([]);
  });

  it("still updates the Copy, and doesn't throw, when the Nudge fails", async () => {
    const id = "01KH00000000000000000000N3";
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await receiveNudging(
      db,
      event("Account added", { id, name: "Acme Unnudged" }),
      memoryNudger({ throws: new Error("IoT is down") }),
    );

    expect(await copyOf(id)).toMatchObject({ name: "Acme Unnudged" });
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});
