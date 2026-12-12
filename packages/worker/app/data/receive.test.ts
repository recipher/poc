// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type {
  AccountAnnouncedEvent,
  AccountDetailType,
  AccountEvent,
  AccountRecord,
  EmailChangedEvent,
  WorkerEvent,
} from "@poc/events";
import {
  memoryPublisher,
  type Publisher,
  type ReceivedEvent,
} from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import { fakeWriter } from "@poc/fga/testing";
import { memoryNudger, type Nudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";
import { describe, expect, it, vi } from "vitest";

import { workers as seeded } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { receive as receiveWith } from "./receive.server.ts";
import type { WorkerInput } from "./worker-input.server.ts";
import { createWorkerData } from "./workers.server.ts";

const db = await testDb<DB>();

/** `receive`, publishing to memory. */
const receiveNudging = (
  db: Kysely<DB>,
  event: ReceivedEvent,
  nudger: Nudger,
  publisher: Publisher = memoryPublisher(),
) => receiveWith(db, event, nudger, publisher, fakeWriter());

/** `receive`, for the tests that don't look at its Nudges. */
const receive = (db: Kysely<DB>, event: ReceivedEvent) =>
  receiveNudging(db, event, memoryNudger());

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

const acme: AccountRecord = {
  id: "01KH00000000000000000000A1",
  name: "Acme Construction",
  ownerEmail: "priyashah@recipher.co.uk",
  country: "GB",
  region: "GB-ENG",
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
  detailType: AccountDetailType | AccountAnnouncedEvent["detailType"],
  account: Partial<AccountRecord> = {},
): AccountEvent | AccountAnnouncedEvent {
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
      region: "GB-ENG",
      ownerEmail: "priyashah@recipher.co.uk",
      memberEmails: [],
      archived: false,
      version: 1,
    });
  });

  it("keeps the Account's members by email as a key, through a later Event that carries none", async () => {
    const id = "01KH00000000000000000000AM";
    await receive(
      db,
      event("Account added", {
        id,
        members: [
          { email: " Wes@Members.TEST", roles: ["workforce_manager"] },
          { email: "pam@members.test", roles: ["payroll_manager"] },
        ],
      }),
    );
    expect(await copyOf(id)).toMatchObject({
      memberEmails: ["wes@members.test", "pam@members.test"],
    });

    await receive(db, event("Account announced", { id, version: 2 }));

    expect(await copyOf(id)).toMatchObject({
      version: 2,
      memberEmails: ["wes@members.test", "pam@members.test"],
    });
  });

  it("keeps no Region from an Event from before Accounts had one", async () => {
    const id = "01KH00000000000000000000A9";
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { region, ...before } = acme;
    await receive(db, {
      ...event("Account added"),
      detail: {
        id: "01KH0000000000000000000EZ9",
        by,
        account: { ...before, id },
      },
    });

    expect(await copyOf(id)).toMatchObject({ region: null });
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
        region: null,
        ownerEmail: "tomhughes@recipher.co.uk",
        version: 2,
      }),
    );

    expect(await copyOf(id)).toEqual({
      id,
      name: "Acme Demolition",
      country: "FR",
      region: null,
      ownerEmail: "tomhughes@recipher.co.uk",
      memberEmails: [],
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
      region: "GB-ENG",
      ownerEmail: "priyashah@recipher.co.uk",
      memberEmails: [],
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

  it("adds an Account announced that it hasn't seen, as npm run announce fills a Copy", async () => {
    const id = "01KH00000000000000000000A8";

    await receive(
      db,
      event("Account announced", { id, archived: true, version: 4 }),
    );

    expect(await copyOf(id)).toEqual({
      id,
      name: "Acme Construction",
      country: "GB",
      region: "GB-ENG",
      ownerEmail: "priyashah@recipher.co.uk",
      memberEmails: [],
      archived: true,
      version: 4,
    });
  });

  it("changes nothing for an Account announced at an older version than the Copy's", async () => {
    const id = "01KH00000000000000000000A9";
    await receive(
      db,
      event("Account changed", { id, name: "Acme Two", version: 3 }),
    );

    await receive(
      db,
      event("Account announced", { id, name: "Acme One", version: 2 }),
    );

    expect(await copyOf(id)).toMatchObject({ name: "Acme Two", version: 3 });
  });

  it("changes nothing, and nudges nobody, for an Account announced again", async () => {
    const id = "01KH0000000000000000000A10";
    await receive(db, event("Account announced", { id, version: 2 }));
    const before = await copyOf(id);
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      event("Account announced", { id, version: 2 }),
      nudged,
    );

    expect(await copyOf(id)).toEqual(before);
    expect(nudged.nudged).toEqual([]);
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

describe("clearing Worker's cached lists from Account's Events", () => {
  const cache = listCache(db);
  const key = (email: string) => ({
    email,
    relation: "can_view",
    type: "worker",
  });
  const fetched = new Date("2026-12-09T09:00:00Z");
  /** Each of `emails` has a cached Worker list, fetched at `fetched`. */
  async function cached(...emails: string[]) {
    for (const email of emails) {
      await cache.put(key(email), { ids: ["x"], fetchedAt: fetched });
    }
  }
  const fetchedAt = async (email: string) =>
    (await cache.get(key(email)))?.fetchedAt;

  it("clears the Owners’ before and after when an Account changes Owner", async () => {
    const id = "01KH00000000000000000000L1";
    await receive(
      db,
      event("Account added", { id, ownerEmail: "old@owner.test" }),
    );
    await cached("old@owner.test", "new@owner.test", "bystander@owner.test");

    await receive(
      db,
      event("Account changed", {
        id,
        ownerEmail: " New@Owner.TEST",
        version: 2,
      }),
    );

    expect(await fetchedAt("old@owner.test")).toEqual(new Date(0));
    expect(await fetchedAt("new@owner.test")).toEqual(new Date(0));
    expect(await fetchedAt("bystander@owner.test")).toEqual(fetched);
  });

  it("clears nothing for a duplicate or stale Event", async () => {
    const id = "01KH00000000000000000000L2";
    await receive(
      db,
      event("Account changed", {
        id,
        ownerEmail: "kept@owner.test",
        version: 2,
      }),
    );
    await cached("kept@owner.test", "stale@owner.test");

    await receive(
      db,
      event("Account added", {
        id,
        ownerEmail: "stale@owner.test",
        version: 1,
      }),
    );

    expect(await fetchedAt("kept@owner.test")).toEqual(fetched);
    expect(await fetchedAt("stale@owner.test")).toEqual(fetched);
  });

  it("clears the members’ before and after when an Account's members change", async () => {
    const id = "01KH00000000000000000000L4";
    await receive(
      db,
      event("Account added", { id, ownerEmail: "owner@members.test" }),
    );
    await cached(
      "owner@members.test",
      "kept@members.test",
      "removed@members.test",
      "added@members.test",
      "bystander@members.test",
    );
    const changed = event("Account changed", {
      id,
      ownerEmail: "owner@members.test",
      members: [
        { email: "kept@members.test", roles: ["workforce_manager"] },
        { email: "added@members.test", roles: ["workforce_manager"] },
      ],
      version: 2,
    });

    await receive(db, {
      ...changed,
      detail: {
        ...changed.detail,
        before: {
          members: [
            { email: "kept@members.test", roles: ["payroll_manager"] },
            { email: "removed@members.test", roles: ["workforce_manager"] },
          ],
        },
      },
    } as AccountEvent);

    for (const email of [
      "owner@members.test",
      "kept@members.test",
      "removed@members.test",
      "added@members.test",
    ]) {
      expect(await fetchedAt(email)).toEqual(new Date(0));
    }
    expect(await fetchedAt("bystander@members.test")).toEqual(fetched);
  });

  it("clears the members’ of an Event whose members didn't change", async () => {
    const id = "01KH00000000000000000000L5";
    await cached("member@unchanged.test");

    await receive(
      db,
      event("Account added", {
        id,
        ownerEmail: "owner@unchanged.test",
        members: [
          { email: "member@unchanged.test", roles: ["payroll_manager"] },
        ],
      }),
    );

    expect(await fetchedAt("member@unchanged.test")).toEqual(new Date(0));
  });

  it("clears only the new Owner’s when the Copy knew no Owner", async () => {
    const id = "01KH00000000000000000000L3";
    await receive(db, event("Account added", { id, ownerEmail: null }));
    await cached("first@owner.test");

    await receive(
      db,
      event("Account changed", {
        id,
        ownerEmail: "first@owner.test",
        version: 2,
      }),
    );

    expect(await fetchedAt("first@owner.test")).toEqual(new Date(0));
  });
});

/** Its own database, so the Workers, Events and History there are its own. */
const movingDb = await testDb<DB>();

describe("receiving Settings' Email changed", () => {
  const db = movingDb;
  const alice = {
    id: "auth0|alice",
    name: "Alice",
    email: "alice@example.com",
  };
  const data = createWorkerData(db, alice, memoryPublisher(), fakeWriter());

  let changes = 0;
  /** Settings' `Email changed`, moving `from` to `to`, with its own id. */
  function emailChanged(
    from: string,
    to: string,
    id = `01KH000000000000000000C${String((changes += 1)).padStart(3, "0")}`,
  ): EmailChangedEvent {
    return {
      source: "poc.settings",
      detailType: "Email changed",
      detail: {
        id,
        userId: "auth0|someone",
        from,
        to,
        at: "2026-12-08T10:00:00.000Z",
      },
    };
  }

  /** Adds a Worker with `email`, as Alice. */
  async function added(email: string): Promise<string> {
    const result = await data.addWorker({
      name: "Mia Novak",
      role: "Painter",
      location: "York",
      status: "Active",
      country: "GB",
      region: null,
      email,
      startDate: "2026-02-02",
      accountId: null,
    } satisfies WorkerInput);
    if (!result.ok) throw new Error(result.failure);
    return result.value.id;
  }

  const workerOf = (id: string) =>
    db
      .selectFrom("workers")
      .select(["email", "version", "archived", "updatedBy"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();

  const historyOf = async (id: string) =>
    (await data.listChanges(id, { size: 100 })).changes;

  it("moves the Worker whose email is the old one, matching across case and whitespace", async () => {
    const id = await added(" Mia.Novak@Example.COM");
    const publisher = memoryPublisher();

    await receiveNudging(
      db,
      emailChanged("mia.novak@example.com", "mia@novak.test"),
      memoryNudger(),
      publisher,
    );

    expect(await workerOf(id)).toEqual({
      email: "mia@novak.test",
      version: 2,
      archived: false,
      updatedBy: SYSTEM,
    });
  });

  it("records the move as a Change by System, for an Email change", async () => {
    const id = await added("theo.hart@example.com");

    await receive(db, emailChanged("theo.hart@example.com", "theo@hart.test"));

    expect((await historyOf(id))[0]).toEqual({
      id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
      kind: "edited",
      version: 2,
      by: SYSTEM,
      reason: "Email change",
      at: expect.any(Date),
      before: { email: "theo.hart@example.com" },
      after: { email: "theo@hart.test" },
    });
  });

  it("announces the move as Worker changed, by System, and publishes it", async () => {
    const id = await added("ines.costa@example.com");
    const publisher = memoryPublisher();

    await receiveNudging(
      db,
      emailChanged("ines.costa@example.com", "ines@costa.test"),
      memoryNudger(),
      publisher,
    );

    expect(publisher.published).toEqual([
      {
        source: "poc.worker",
        detailType: "Worker changed",
        detail: {
          id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
          by: SYSTEM,
          worker: expect.objectContaining({
            id,
            email: "ines@costa.test",
            version: 2,
            updatedBy: SYSTEM,
          }),
          before: { email: "ines.costa@example.com" },
        },
      },
    ]);
    expect(await db.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("moves an Archived Worker too, leaving it Archived", async () => {
    const id = await added("ola.berg@example.com");
    await data.archiveWorker(id);

    await receive(db, emailChanged("ola.berg@example.com", "ola@berg.test"));

    expect(await workerOf(id)).toMatchObject({
      email: "ola@berg.test",
      version: 3,
      archived: true,
    });
  });

  it("leaves Workers with other Owners alone", async () => {
    const before = await db
      .selectFrom("workers")
      .select(["id", "email", "version"])
      .where(
        "email",
        "in",
        seeded.map((worker) => worker.email),
      )
      .orderBy("id")
      .execute();
    const id = await added("kai.lund@example.com");

    await receive(db, emailChanged("kai.lund@example.com", "kai@lund.test"));

    expect(
      await db
        .selectFrom("workers")
        .select(["id", "email", "version"])
        .where(
          "id",
          "in",
          before.map((worker) => worker.id),
        )
        .orderBy("id")
        .execute(),
    ).toEqual(before);
    expect(await workerOf(id)).toMatchObject({ email: "kai@lund.test" });
  });

  it("changes nothing for a duplicate", async () => {
    const id = await added("noor.haddad@example.com");
    const event = emailChanged("noor.haddad@example.com", "noor@haddad.test");
    await receive(db, event);
    const publisher = memoryPublisher();

    await receiveNudging(db, event, memoryNudger(), publisher);

    expect(await workerOf(id)).toMatchObject({
      email: "noor@haddad.test",
      version: 2,
    });
    expect(await historyOf(id)).toHaveLength(2);
    expect(publisher.batches).toEqual([]);
  });

  it("changes nothing for a stale Event, from an email the Worker has moved on from", async () => {
    const id = await added("luca.ferri@example.com");
    await receive(
      db,
      emailChanged("luca.ferri@example.com", "luca@ferri.test"),
    );
    await receive(db, emailChanged("luca@ferri.test", "luca@ferri.example"));
    const publisher = memoryPublisher();

    await receiveNudging(
      db,
      emailChanged("luca.ferri@example.com", "luca@ferri.test"),
      memoryNudger(),
      publisher,
    );

    expect(await workerOf(id)).toMatchObject({
      email: "luca@ferri.example",
      version: 3,
    });
    expect(publisher.batches).toEqual([]);
  });

  // A Worker on the new email whose User Access never made (ADR 0031's
  // consequences): the User takes it over, and an Administrator settles the
  // two records. Moving the old one would clash on `workers_email_key`,
  // which no retry fixes.
  it("leaves a Worker on the old email where another Worker has the new one, saying so, and doesn't fail the Event", async () => {
    const id = await added("rhea.moss@example.com");
    const other = await added("Rhea@Moss.test");
    const publisher = memoryPublisher();
    const logged = vi.spyOn(console, "warn").mockImplementation(() => {});

    await receiveNudging(
      db,
      emailChanged("rhea.moss@example.com", "rhea@moss.test"),
      memoryNudger(),
      publisher,
    );

    expect(await workerOf(id)).toMatchObject({
      email: "rhea.moss@example.com",
      version: 1,
    });
    expect(await workerOf(other)).toMatchObject({
      email: "Rhea@Moss.test",
      version: 1,
    });
    expect(await historyOf(id)).toHaveLength(1);
    expect(publisher.batches).toEqual([]);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining(id));
    expect(logged).toHaveBeenCalledWith(expect.stringContaining(other));
    logged.mockRestore();
  });

  it("nudges nobody: NudgeForwarder nudges Worker's pages from the Event", async () => {
    await added("ada.byrne@example.com");
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      emailChanged("ada.byrne@example.com", "ada@byrne.test"),
      nudged,
    );

    expect(nudged.nudged).toEqual([]);
  });
});
