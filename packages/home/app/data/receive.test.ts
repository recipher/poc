// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  AccountAnnouncedEvent,
  AccountDetailType,
  AccountEvent,
  AccountRecord,
  WorkerAnnouncedEvent,
  WorkerDetailType,
  WorkerEvent,
  WorkerRecord,
} from "@poc/events";
import type { ReceivedEvent } from "@poc/events/server";
import { memoryNudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive as receiveNudging } from "./receive.server.ts";

const db = await testDb<DB>();

/** `receive`, for the tests that don't look at its Nudges. */
const receive = (db: Kysely<DB>, event: ReceivedEvent) =>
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
  accountId: null,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

const acme: AccountRecord = {
  id: "01KH00000000000000000000A1",
  name: "Acme Construction",
  ownerEmail: "priyashah@recipher.co.uk",
  country: "GB",
  plan: "Team",
  status: "Trial",
  customerSince: "2021-03-14",
  seats: 3,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

let events = 0;
const nextId = () => {
  events += 1;
  return `01KH0000000000000000000E${String(events).padStart(2, "0")}`;
};

function workerEvent(
  detailType: WorkerDetailType | WorkerAnnouncedEvent["detailType"],
  worker: Partial<WorkerRecord> = {},
): WorkerEvent | WorkerAnnouncedEvent {
  return {
    source: "poc.worker",
    detailType,
    detail: { id: nextId(), by, worker: { ...mia, ...worker } },
  };
}

function accountEvent(
  detailType: AccountDetailType | AccountAnnouncedEvent["detailType"],
  account: Partial<AccountRecord> = {},
): AccountEvent | AccountAnnouncedEvent {
  return {
    source: "poc.account",
    detailType,
    detail: { id: nextId(), by, account: { ...acme, ...account } },
  };
}

const workerCopy = (id: string) =>
  db
    .selectFrom("workerCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

const accountCopy = (id: string) =>
  db
    .selectFrom("accountCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

describe("receiving Worker's Events into Home's Copy of Workers", () => {
  it("adds a Worker it hasn't seen", async () => {
    await receive(db, workerEvent("Worker added"));

    expect(await workerCopy(mia.id)).toEqual({
      id: mia.id,
      status: "Active",
      archived: false,
      version: 1,
    });
  });

  it("applies a higher version", async () => {
    const id = "01KH00000000000000000000W2";
    await receive(db, workerEvent("Worker added", { id }));

    await receive(
      db,
      workerEvent("Worker changed", { id, status: "On leave", version: 2 }),
    );

    expect(await workerCopy(id)).toEqual({
      id,
      status: "On leave",
      archived: false,
      version: 2,
    });
  });

  it("changes nothing for a duplicate of the version it holds", async () => {
    const id = "01KH00000000000000000000W3";
    await receive(db, workerEvent("Worker changed", { id, version: 3 }));

    await receive(
      db,
      workerEvent("Worker changed", { id, status: "Inactive", version: 3 }),
    );

    expect(await workerCopy(id)).toMatchObject({
      status: "Active",
      version: 3,
    });
  });

  it("changes nothing for an older version arriving late, and adds a Worker whose change arrives first", async () => {
    const id = "01KH00000000000000000000W4";
    await receive(
      db,
      workerEvent("Worker changed", { id, status: "On leave", version: 2 }),
    );
    expect(await workerCopy(id)).toEqual({
      id,
      status: "On leave",
      archived: false,
      version: 2,
    });

    await receive(db, workerEvent("Worker added", { id, version: 1 }));

    expect(await workerCopy(id)).toMatchObject({
      status: "On leave",
      version: 2,
    });
  });

  it("keeps an Archived Worker, marked Archived, and restores it", async () => {
    const id = "01KH00000000000000000000W5";
    await receive(db, workerEvent("Worker added", { id }));

    await receive(
      db,
      workerEvent("Worker archived", { id, archived: true, version: 2 }),
    );
    expect(await workerCopy(id)).toMatchObject({ archived: true, version: 2 });

    await receive(
      db,
      workerEvent("Worker restored", { id, archived: false, version: 3 }),
    );
    expect(await workerCopy(id)).toMatchObject({ archived: false, version: 3 });
  });
});

describe("receiving Account's Events into Home's Copy of Accounts", () => {
  it("adds an Account it hasn't seen", async () => {
    await receive(db, accountEvent("Account added"));

    expect(await accountCopy(acme.id)).toEqual({
      id: acme.id,
      status: "Trial",
      archived: false,
      version: 1,
    });
  });

  it("applies a higher version", async () => {
    const id = "01KH00000000000000000000A2";
    await receive(db, accountEvent("Account added", { id }));

    await receive(
      db,
      accountEvent("Account changed", { id, status: "Active", version: 2 }),
    );

    expect(await accountCopy(id)).toEqual({
      id,
      status: "Active",
      archived: false,
      version: 2,
    });
  });

  it("changes nothing for a duplicate of the version it holds", async () => {
    const id = "01KH00000000000000000000A3";
    await receive(db, accountEvent("Account changed", { id, version: 3 }));

    await receive(
      db,
      accountEvent("Account changed", { id, status: "Churned", version: 3 }),
    );

    expect(await accountCopy(id)).toMatchObject({
      status: "Trial",
      version: 3,
    });
  });

  it("changes nothing for an older version arriving late, and adds an Account whose change arrives first", async () => {
    const id = "01KH00000000000000000000A4";
    await receive(
      db,
      accountEvent("Account changed", { id, status: "Churned", version: 2 }),
    );
    expect(await accountCopy(id)).toEqual({
      id,
      status: "Churned",
      archived: false,
      version: 2,
    });

    await receive(db, accountEvent("Account added", { id, version: 1 }));

    expect(await accountCopy(id)).toMatchObject({
      status: "Churned",
      version: 2,
    });
  });

  it("keeps an Archived Account, marked Archived, and restores it", async () => {
    const id = "01KH00000000000000000000A5";
    await receive(db, accountEvent("Account added", { id }));

    await receive(
      db,
      accountEvent("Account archived", { id, archived: true, version: 2 }),
    );
    expect(await accountCopy(id)).toMatchObject({ archived: true, version: 2 });

    await receive(
      db,
      accountEvent("Account restored", { id, archived: false, version: 3 }),
    );
    expect(await accountCopy(id)).toMatchObject({
      archived: false,
      version: 3,
    });
  });
});

describe("receiving Account announced into Home's Copy of Accounts", () => {
  it("adds an Account it hasn't seen, as npm run announce fills a Copy", async () => {
    const id = "01KH00000000000000000000A6";

    await receive(
      db,
      accountEvent("Account announced", { id, archived: true, version: 4 }),
    );

    expect(await accountCopy(id)).toEqual({
      id,
      status: "Trial",
      archived: true,
      version: 4,
    });
  });

  it("changes nothing for an older version than the Copy's", async () => {
    const id = "01KH00000000000000000000A7";
    await receive(
      db,
      accountEvent("Account changed", { id, status: "Churned", version: 3 }),
    );

    await receive(
      db,
      accountEvent("Account announced", { id, status: "Active", version: 2 }),
    );

    expect(await accountCopy(id)).toMatchObject({
      status: "Churned",
      version: 3,
    });
  });

  it("changes nothing, and nudges nobody, when announced again", async () => {
    const id = "01KH00000000000000000000A8";
    await receive(db, accountEvent("Account announced", { id, version: 2 }));
    const before = await accountCopy(id);
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      accountEvent("Account announced", { id, version: 2 }),
      nudged,
    );

    expect(await accountCopy(id)).toEqual(before);
    expect(nudged.nudged).toEqual([]);
  });
});

describe("receiving Worker announced into Home's Copy of Workers", () => {
  it("adds a Worker it hasn't seen, as npm run announce fills a Copy", async () => {
    const id = "01KH00000000000000000000W6";

    await receive(
      db,
      workerEvent("Worker announced", { id, archived: true, version: 4 }),
    );

    expect(await workerCopy(id)).toEqual({
      id,
      status: "Active",
      archived: true,
      version: 4,
    });
  });

  it("changes nothing for an older version than the Copy's", async () => {
    const id = "01KH00000000000000000000W7";
    await receive(
      db,
      workerEvent("Worker changed", { id, status: "Inactive", version: 3 }),
    );

    await receive(
      db,
      workerEvent("Worker announced", { id, status: "Active", version: 2 }),
    );

    expect(await workerCopy(id)).toMatchObject({
      status: "Inactive",
      version: 3,
    });
  });
});

describe("receiving one kind of Event", () => {
  it("leaves the other kind's Copy alone, even for the same id", async () => {
    const id = "01KH00000000000000000000X1";

    await receive(db, workerEvent("Worker added", { id }));

    expect(await workerCopy(id)).toBeDefined();
    expect(await accountCopy(id)).toBeUndefined();
  });
});

describe("nudging Home's pages once its Copies have changed", () => {
  it("sends one worker Nudge on Home's topic for each change to the Copy of Workers", async () => {
    const id = "01KH00000000000000000000N1";
    const nudged = memoryNudger();

    await receiveNudging(db, workerEvent("Worker added", { id }), nudged);
    await receiveNudging(
      db,
      workerEvent("Worker archived", { id, archived: true, version: 2 }),
      nudged,
    );

    expect(nudged.nudged).toEqual([
      { app: "home", nudge: { kind: "worker", id } },
      { app: "home", nudge: { kind: "worker", id } },
    ]);
  });

  it("sends one account Nudge on Home's topic for a change to the Copy of Accounts", async () => {
    const id = "01KH00000000000000000000N2";
    const nudged = memoryNudger();

    await receiveNudging(db, accountEvent("Account added", { id }), nudged);

    expect(nudged.nudged).toEqual([
      { app: "home", nudge: { kind: "account", id } },
    ]);
  });

  it("sends none for a duplicate or stale Event", async () => {
    const id = "01KH00000000000000000000N3";
    await receive(db, workerEvent("Worker changed", { id, version: 2 }));
    await receive(db, accountEvent("Account changed", { id, version: 2 }));
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      workerEvent("Worker changed", { id, version: 2 }),
      nudged,
    );
    await receiveNudging(
      db,
      workerEvent("Worker added", { id, version: 1 }),
      nudged,
    );
    await receiveNudging(
      db,
      accountEvent("Account changed", { id, version: 2 }),
      nudged,
    );
    await receiveNudging(
      db,
      accountEvent("Account added", { id, version: 1 }),
      nudged,
    );

    expect(nudged.nudged).toEqual([]);
  });

  it("still updates the Copy, and doesn't throw, when the Nudge fails", async () => {
    const id = "01KH00000000000000000000N4";
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await receiveNudging(
      db,
      workerEvent("Worker added", { id, status: "On leave" }),
      memoryNudger({ throws: new Error("IoT is down") }),
    );

    expect(await workerCopy(id)).toMatchObject({ status: "On leave" });
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe("receiving Settings' Email changed", () => {
  it("ignores it: Home keeps no Owner emails", async () => {
    const workers = await db.selectFrom("workerCopies").selectAll().execute();
    const accounts = await db.selectFrom("accountCopies").selectAll().execute();
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      {
        source: "poc.settings",
        detailType: "Email changed",
        detail: {
          id: "01KH00000000000000000000C1",
          userId: "auth0|mia",
          from: "mia.novak@example.com",
          to: "mia@novak.test",
          at: "2026-12-08T10:00:00.000Z",
        },
      },
      nudged,
    );

    expect(await db.selectFrom("workerCopies").selectAll().execute()).toEqual(
      workers,
    );
    expect(await db.selectFrom("accountCopies").selectAll().execute()).toEqual(
      accounts,
    );
    expect(nudged.nudged).toEqual([]);
  });
});

describe("receiving Entities' Legal Entity Events", () => {
  it("ignores them: Home keeps no Copy of Legal Entities", async () => {
    const workers = await db.selectFrom("workerCopies").selectAll().execute();
    const accounts = await db.selectFrom("accountCopies").selectAll().execute();
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      {
        source: "poc.entities",
        detailType: "Legal Entity added",
        detail: {
          id: nextId(),
          by,
          legalEntity: {
            id: acme.id,
            legalName: "Acme Construction Ltd",
            country: "GB",
            registrationNumber: "01234567",
            accountId: acme.id,
            archived: false,
            version: 9,
            updatedAt: "2026-12-05T10:00:00.000Z",
            updatedBy: by,
          },
        },
      },
      nudged,
    );

    expect(await db.selectFrom("workerCopies").selectAll().execute()).toEqual(
      workers,
    );
    expect(await db.selectFrom("accountCopies").selectAll().execute()).toEqual(
      accounts,
    );
    expect(nudged.nudged).toEqual([]);
  });
});
