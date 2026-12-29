// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type {
  AccountEvent,
  CountryYearSnapshotDetail,
  CountryYearSnapshotEvent,
  EmailChangedEvent,
  LegalEntityDetailType,
  LegalEntityAnnouncedEvent,
  LegalEntityEvent,
  LegalEntityRecord,
  WorkerAnnouncedEvent,
  WorkerDetailType,
  WorkerEvent,
  WorkerRecord,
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

import { accounts as seeded } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import type { AccountInput } from "./account-input.server.ts";
import { createAccountData } from "./accounts.server.ts";
import { receive as receiveWith } from "./receive.server.ts";

const db = await testDb<DB>();

const receiveNudging = (
  db: Kysely<DB>,
  event: ReceivedEvent,
  nudger: Nudger,
  publisher: Publisher = memoryPublisher(),
) => receiveWith(db, event, nudger, publisher, fakeWriter());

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
  accountId: "01KH00000000000000000000A1",
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

let events = 0;
function event(
  detailType: WorkerDetailType | WorkerAnnouncedEvent["detailType"],
  worker: Partial<WorkerRecord> = {},
): WorkerEvent | WorkerAnnouncedEvent {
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

  it("adds a Worker announced that it hasn't seen, and ignores one older than the Copy's", async () => {
    const id = "01KH00000000000000000000W9";

    await receive(
      db,
      event("Worker announced", { id, archived: true, version: 4 }),
    );
    await receive(
      db,
      event("Worker announced", { id, name: "Mia One", version: 3 }),
    );

    expect(await copyOf(id)).toMatchObject({
      name: "Mia Novak",
      archived: true,
      version: 4,
    });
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

const acmeLtd: LegalEntityRecord = {
  id: "01KH00000000000000000000G1",
  legalName: "Acme Construction Ltd",
  country: "GB",
  region: "GB-SCT",
  registrationNumber: "01234567",
  accountId: seeded[0].id,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

function legalEntityEvent(
  detailType: LegalEntityDetailType | LegalEntityAnnouncedEvent["detailType"],
  legalEntity: Partial<LegalEntityRecord> = {},
): LegalEntityEvent | LegalEntityAnnouncedEvent {
  events += 1;
  return {
    source: "poc.entities",
    detailType,
    detail: {
      id: `01KH0000000000000000000E${String(events).padStart(2, "0")}`,
      by,
      legalEntity: { ...acmeLtd, ...legalEntity },
    },
  };
}

const legalEntityCopyOf = (id: string) =>
  db
    .selectFrom("legalEntityCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

describe("receiving Entities' Legal Entity Events into Account's Copy", () => {
  it("adds a Legal Entity it hasn't seen", async () => {
    await receive(db, legalEntityEvent("Legal Entity added"));

    expect(await legalEntityCopyOf(acmeLtd.id)).toEqual({
      id: acmeLtd.id,
      accountId: seeded[0].id,
      legalName: "Acme Construction Ltd",
      country: "GB",
      region: "GB-SCT",
      registrationNumber: "01234567",
      archived: false,
      version: 1,
    });
  });

  it("keeps no Region from an Event that has none, or from before Legal Entities had one", async () => {
    const id = "01KH00000000000000000000G9";
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { region, ...before } = acmeLtd;
    await receive(db, {
      ...legalEntityEvent("Legal Entity added"),
      detail: {
        id: "01KH0000000000000000000EZ9",
        by,
        legalEntity: { ...before, id },
      },
    });

    expect(await legalEntityCopyOf(id)).toMatchObject({ region: null });
  });

  it("applies a change with a higher version", async () => {
    const id = "01KH00000000000000000000G2";
    await receive(db, legalEntityEvent("Legal Entity added", { id }));

    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        id,
        legalName: "Acme Group Ltd",
        country: "IE",
        region: null,
        registrationNumber: null,
        version: 2,
      }),
    );

    expect(await legalEntityCopyOf(id)).toEqual({
      id,
      accountId: seeded[0].id,
      legalName: "Acme Group Ltd",
      country: "IE",
      region: null,
      registrationNumber: null,
      archived: false,
      version: 2,
    });
  });

  it("keeps an Archived Legal Entity, marked Archived, and restores it", async () => {
    const id = "01KH00000000000000000000G3";
    await receive(db, legalEntityEvent("Legal Entity added", { id }));

    await receive(
      db,
      legalEntityEvent("Legal Entity archived", {
        id,
        archived: true,
        version: 2,
      }),
    );
    expect(await legalEntityCopyOf(id)).toMatchObject({
      archived: true,
      version: 2,
    });

    await receive(
      db,
      legalEntityEvent("Legal Entity restored", {
        id,
        archived: false,
        version: 3,
      }),
    );
    expect(await legalEntityCopyOf(id)).toMatchObject({
      archived: false,
      version: 3,
    });
  });

  it("changes nothing for an older version arriving late", async () => {
    const id = "01KH00000000000000000000G4";
    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        id,
        legalName: "Acme Two Ltd",
        version: 2,
      }),
    );

    await receive(db, legalEntityEvent("Legal Entity added", { id }));

    expect(await legalEntityCopyOf(id)).toMatchObject({
      legalName: "Acme Two Ltd",
      version: 2,
    });
  });

  it("changes nothing for a repeat", async () => {
    const id = "01KH00000000000000000000G5";
    const added = legalEntityEvent("Legal Entity added", { id });
    await receive(db, added);
    const before = await legalEntityCopyOf(id);

    await receive(db, added);
    await receive(
      db,
      legalEntityEvent("Legal Entity added", { id, legalName: "Other Ltd" }),
    );

    expect(await legalEntityCopyOf(id)).toEqual(before);
  });

  it("ignores an Internal Legal Entity, which belongs to no Account", async () => {
    const id = "01KH00000000000000000000G6";

    await receive(
      db,
      legalEntityEvent("Legal Entity added", {
        id,
        legalName: "Recipher Ltd",
        accountId: null,
      }),
    );

    expect(await legalEntityCopyOf(id)).toBeUndefined();
  });

  it("adds a Legal Entity announced that it hasn't seen, as Entities' npm run announce fills a Copy", async () => {
    const id = "01KH00000000000000000000GA";

    await receive(
      db,
      legalEntityEvent("Legal Entity announced", {
        id,
        archived: true,
        version: 4,
      }),
    );

    expect(await legalEntityCopyOf(id)).toMatchObject({
      archived: true,
      version: 4,
    });
  });

  it("ignores Entities' Pay group Events, which Account keeps no Copy of", async () => {
    const nudged = memoryNudger();
    const payGroup = {
      id: "01KH00000000000000000000GB",
      name: "Monthly",
      legalEntityId: acmeLtd.id,
      archived: false,
      version: 1,
      updatedAt: "2026-12-05T10:00:00.000Z",
      updatedBy: by,
    };
    const detail = { id: "01KH0000000000000000000EZ8", by, payGroup };

    await receiveNudging(
      db,
      { source: "poc.entities", detailType: "Pay group added", detail },
      nudged,
    );
    await receiveNudging(
      db,
      { source: "poc.entities", detailType: "Pay group announced", detail },
      nudged,
    );

    expect(await legalEntityCopyOf(payGroup.id)).toBeUndefined();
    expect(nudged.nudged).toEqual([]);
  });

  it("ignores Working week Events, which Account keeps no Copy of", async () => {
    const source = "poc.holidays";
    const heldCountryYears = () =>
      db.selectFrom("holidayCountryYears").selectAll().execute();
    const before = await heldCountryYears();
    const nudged = memoryNudger();
    const workingWeek = {
      id: "01KH00000000000000000000GC",
      country: "AE",
      days: [1, 2, 3, 4, 5],
      removed: false,
      version: 1,
      updatedAt: "2026-12-05T10:00:00.000Z",
      updatedBy: by,
    };
    const detail = { id: "01KH0000000000000000000EZ9", by, workingWeek };

    for (const detailType of [
      "Working week added",
      "Working week changed",
      "Working week announced",
    ] as const) {
      await receiveNudging(db, { source, detailType, detail }, nudged);
    }

    expect(await heldCountryYears()).toEqual(before);
    expect(await legalEntityCopyOf(workingWeek.id)).toBeUndefined();
    expect(nudged.nudged).toEqual([]);
  });

  it("puts nothing on the Account's History", async () => {
    const history = () =>
      db
        .selectFrom("history")
        .selectAll()
        .where("recordId", "=", seeded[0].id)
        .execute();
    const before = await history();
    const id = "01KH00000000000000000000G7";

    await receive(db, legalEntityEvent("Legal Entity added", { id }));
    await receive(
      db,
      legalEntityEvent("Legal Entity archived", {
        id,
        archived: true,
        version: 2,
      }),
    );

    expect(await history()).toEqual(before);
  });
});

describe("nudging Account's pages once its Copy of Legal Entities has changed", () => {
  it("sends exactly one legal-entity Nudge, with the Legal Entity's id, on Account's topic when the Copy changes", async () => {
    const id = "01KH00000000000000000000L1";
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      legalEntityEvent("Legal Entity added", { id }),
      nudged,
    );

    expect(nudged.nudged).toEqual([
      { app: "account", nudge: { kind: "legal-entity", id } },
    ]);
  });

  it("sends one for each change to the Copy", async () => {
    const id = "01KH00000000000000000000L2";
    await receive(db, legalEntityEvent("Legal Entity added", { id }));
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      legalEntityEvent("Legal Entity archived", {
        id,
        archived: true,
        version: 2,
      }),
      nudged,
    );

    expect(nudged.nudged).toEqual([
      { app: "account", nudge: { kind: "legal-entity", id } },
    ]);
  });

  it("sends none for a repeat or an older version", async () => {
    const id = "01KH00000000000000000000L3";
    const changed = legalEntityEvent("Legal Entity changed", {
      id,
      legalName: "Acme Two Ltd",
      version: 2,
    });
    await receive(db, changed);
    const nudged = memoryNudger();

    await receiveNudging(db, changed, nudged);
    await receiveNudging(
      db,
      legalEntityEvent("Legal Entity added", { id }),
      nudged,
    );

    expect(nudged.nudged).toEqual([]);
  });

  it("sends none for an Internal Legal Entity", async () => {
    const nudged = memoryNudger();

    await receiveNudging(
      db,
      legalEntityEvent("Legal Entity added", {
        id: "01KH00000000000000000000L4",
        legalName: "Recipher Ltd",
        accountId: null,
      }),
      nudged,
    );

    expect(nudged.nudged).toEqual([]);
  });

  it("still updates the Copy, and doesn't throw, when the Nudge fails", async () => {
    const id = "01KH00000000000000000000L5";
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await receiveNudging(
      db,
      legalEntityEvent("Legal Entity added", { id, legalName: "Unnudged Ltd" }),
      memoryNudger({ throws: new Error("IoT is down") }),
    );

    expect(await legalEntityCopyOf(id)).toMatchObject({
      legalName: "Unnudged Ltd",
    });
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

/** Its own database, so the Accounts, Events and History there are its own. */
const movingDb = await testDb<DB>();

describe("receiving Settings' Email changed", () => {
  const db = movingDb;
  const alice = {
    id: "auth0|alice",
    name: "Alice",
    email: "alice@example.com",
  };
  const data = createAccountData(db, alice, memoryPublisher(), fakeWriter());

  let changes = 0;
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

  async function added(ownerEmail: string, name = "Juniper Builds") {
    const result = await data.addAccount({
      name,
      ownerEmail,
      plan: "Team",
      status: "Trial",
      country: "IE",
      region: null,
      customerSince: "2026-02-02",
      seats: 5,
    } satisfies AccountInput);
    if (!result.ok) throw new Error("Couldn't add the Account");
    return result.value.id;
  }

  const accountOf = (id: string) =>
    db
      .selectFrom("accounts")
      .select(["ownerEmail", "version", "archived", "updatedBy"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();

  const historyOf = async (id: string) =>
    (await data.listChanges(id, { size: 100 })).changes;

  it("moves every Account the old email owns, matching across case and whitespace", async () => {
    const ids = [
      await added("Ada@X.test ", "Juniper One"),
      await added("ada@x.test", "Juniper Two"),
      await added(" ADA@x.TEST", "Juniper Three"),
    ];

    await receive(db, emailChanged("ada@x.test", "ada@new.test"));

    for (const id of ids) {
      expect(await accountOf(id)).toEqual({
        ownerEmail: "ada@new.test",
        version: 2,
        archived: false,
        updatedBy: SYSTEM,
      });
    }
  });

  // An Owner may own many Accounts, so unlike a Worker's email, the new
  // email already owning some is no clash (ADR 0031's consequences).
  it("moves the old email's Accounts to join those the new email already owns", async () => {
    const owned = await added("cy@new.test", "Juniper Owned");
    const moving = await added("cy@x.test", "Juniper Moving");

    await receive(db, emailChanged("cy@x.test", "cy@new.test"));

    expect(await accountOf(moving)).toMatchObject({
      ownerEmail: "cy@new.test",
      version: 2,
    });
    expect(await accountOf(owned)).toMatchObject({
      ownerEmail: "cy@new.test",
      version: 1,
    });
  });

  it("records each move as a Change by System, for an Email change", async () => {
    const id = await added("ben@x.test");

    await receive(db, emailChanged("ben@x.test", "ben@new.test"));

    expect((await historyOf(id))[0]).toEqual({
      id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
      kind: "edited",
      version: 2,
      by: SYSTEM,
      reason: "Email change",
      at: expect.any(Date),
      before: { ownerEmail: "ben@x.test" },
      after: { ownerEmail: "ben@new.test" },
    });
  });

  it("announces each move as Account changed, by System, and publishes it", async () => {
    const first = await added("cy@x.test", "Cobalt One");
    const second = await added("cy@x.test", "Cobalt Two");
    const publisher = memoryPublisher();

    await receiveNudging(
      db,
      emailChanged("cy@x.test", "cy@new.test"),
      memoryNudger(),
      publisher,
    );

    const moved = (id: string) => ({
      source: "poc.account",
      detailType: "Account changed",
      detail: {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        by: SYSTEM,
        account: expect.objectContaining({
          id,
          ownerEmail: "cy@new.test",
          version: 2,
          updatedBy: SYSTEM,
        }),
        before: { ownerEmail: "cy@x.test" },
      },
    });
    expect(publisher.published).toEqual(
      expect.arrayContaining([moved(first), moved(second)]),
    );
    expect(publisher.published).toHaveLength(2);
    expect(await db.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("moves an Archived Account too, leaving it Archived", async () => {
    const id = await added("di@x.test");
    await data.archiveAccount(id);

    await receive(db, emailChanged("di@x.test", "di@new.test"));

    expect(await accountOf(id)).toMatchObject({
      ownerEmail: "di@new.test",
      version: 3,
      archived: true,
    });
  });

  it("leaves Accounts with other Owners alone", async () => {
    const others = await db
      .selectFrom("accounts")
      .select(["id", "ownerEmail", "version"])
      .where(
        "id",
        "in",
        seeded.map((account) => account.id),
      )
      .orderBy("id")
      .execute();
    const id = await added("eve@x.test");

    await receive(db, emailChanged("eve@x.test", "eve@new.test"));

    expect(
      await db
        .selectFrom("accounts")
        .select(["id", "ownerEmail", "version"])
        .where(
          "id",
          "in",
          seeded.map((account) => account.id),
        )
        .orderBy("id")
        .execute(),
    ).toEqual(others);
    expect(await accountOf(id)).toMatchObject({ ownerEmail: "eve@new.test" });
  });

  it("changes nothing for a duplicate", async () => {
    const id = await added("fay@x.test");
    const event = emailChanged("fay@x.test", "fay@new.test");
    await receive(db, event);
    const publisher = memoryPublisher();

    await receiveNudging(db, event, memoryNudger(), publisher);

    expect(await accountOf(id)).toMatchObject({
      ownerEmail: "fay@new.test",
      version: 2,
    });
    expect(await historyOf(id)).toHaveLength(2);
    expect(publisher.batches).toEqual([]);
  });

  it("moves a member's memberships to their new email, even on another domain", async () => {
    const first = await added("own@x.test", "Juniper Member One");
    const second = await added("own@x.test", "Juniper Member Two");
    await data.addMember(first, {
      email: "pam@x.test",
      roles: ["payroll_manager"],
    });
    await data.addMember(second, {
      email: "pam@x.test",
      roles: ["payroll_manager", "workforce_manager"],
    });

    await receive(db, emailChanged("pam@x.test", "pam@elsewhere.test"));

    expect(await data.listMembers(first)).toEqual([
      { email: "pam@elsewhere.test", roles: ["payroll_manager"] },
    ]);
    expect(await data.listMembers(second)).toEqual([
      {
        email: "pam@elsewhere.test",
        roles: ["payroll_manager", "workforce_manager"],
      },
    ]);
    expect(await accountOf(first)).toMatchObject({
      ownerEmail: "own@x.test",
      updatedBy: SYSTEM,
    });
  });

  it("records a member's move as a Change by System and announces their members", async () => {
    const id = await added("own@y.test", "Juniper Member History");
    await data.addMember(id, {
      email: "wes@y.test",
      roles: ["workforce_manager"],
    });
    const publisher = memoryPublisher();

    await receiveNudging(
      db,
      emailChanged("wes@y.test", "wes@elsewhere.test"),
      memoryNudger(),
      publisher,
    );

    expect((await historyOf(id))[0]).toMatchObject({
      kind: "edited",
      by: SYSTEM,
      reason: "Email change",
      before: {
        members: [{ email: "wes@y.test", roles: ["workforce_manager"] }],
      },
      after: {
        members: [
          { email: "wes@elsewhere.test", roles: ["workforce_manager"] },
        ],
      },
    });
    expect(publisher.published).toEqual([
      expect.objectContaining({
        detailType: "Account changed",
        detail: expect.objectContaining({
          by: SYSTEM,
          account: expect.objectContaining({
            id,
            ownerEmail: "own@y.test",
            members: [
              { email: "wes@elsewhere.test", roles: ["workforce_manager"] },
            ],
          }),
          before: {
            members: [{ email: "wes@y.test", roles: ["workforce_manager"] }],
          },
        }),
      }),
    ]);
  });

  it("moves a member onto a new email that was a member before, or still is, with the roles of both", async () => {
    const id = await added("own@z.test", "Juniper Member Clash");
    await data.addMember(id, {
      email: "old@z.test",
      roles: ["payroll_manager"],
    });
    await data.removeMember(id, "old@z.test");
    await data.addMember(id, {
      email: "new@z.test",
      roles: ["workforce_manager"],
    });

    await receive(db, emailChanged("new@z.test", "old@z.test"));
    expect(await data.listMembers(id)).toEqual([
      { email: "old@z.test", roles: ["workforce_manager"] },
    ]);

    await data.addMember(id, {
      email: "new@z.test",
      roles: ["payroll_manager"],
    });
    await receive(db, emailChanged("new@z.test", "old@z.test"));
    expect(await data.listMembers(id)).toEqual([
      {
        email: "old@z.test",
        roles: ["payroll_manager", "workforce_manager"],
      },
    ]);
  });

  it("drops a member who moves to the Owner's email", async () => {
    const id = await added("own@w.test", "Juniper Member Owner");
    await data.addMember(id, {
      email: "pam@w.test",
      roles: ["payroll_manager"],
    });

    await receive(db, emailChanged("pam@w.test", "own@w.test"));

    expect(await data.listMembers(id)).toEqual([]);
    expect(await accountOf(id)).toMatchObject({ ownerEmail: "own@w.test" });
  });

  it("changes nothing for a member's duplicate", async () => {
    const id = await added("own@v.test", "Juniper Member Duplicate");
    await data.addMember(id, {
      email: "pam@v.test",
      roles: ["payroll_manager"],
    });
    const event = emailChanged("pam@v.test", "pam@new.test");
    await receive(db, event);
    const publisher = memoryPublisher();

    await receiveNudging(db, event, memoryNudger(), publisher);

    expect(await accountOf(id)).toMatchObject({ version: 3 });
    expect(publisher.batches).toEqual([]);
  });

  it("changes nothing for a stale Event, from an email the Account has moved on from", async () => {
    const id = await added("gus@x.test");
    await receive(db, emailChanged("gus@x.test", "gus@new.test"));
    await receive(db, emailChanged("gus@new.test", "gus@newer.test"));
    const publisher = memoryPublisher();

    await receiveNudging(
      db,
      emailChanged("gus@x.test", "gus@new.test"),
      memoryNudger(),
      publisher,
    );

    expect(await accountOf(id)).toMatchObject({
      ownerEmail: "gus@newer.test",
      version: 3,
    });
    expect(publisher.batches).toEqual([]);
  });
});

function snapshot(
  detailType: CountryYearSnapshotEvent["detailType"],
  detail: Omit<CountryYearSnapshotDetail, "id">,
): CountryYearSnapshotEvent {
  events += 1;
  return {
    source: "poc.holidays",
    detailType,
    detail: {
      id: `01KH0000000000000000000H${String(events).padStart(2, "0")}`,
      ...detail,
    },
  };
}

const christmas = { name: "Christmas Day", date: "2031-12-25", regions: [] };
const standrews = {
  name: "Saint Andrew's Day",
  date: "2031-11-30",
  observed: "2031-12-01",
  regions: ["GB-SCT"],
};

const countryYear = (country: string, year: number) =>
  db
    .selectFrom("holidayCountryYears")
    .select(["country", "year", "version", "holidays"])
    .where("country", "=", country)
    .where("year", "=", year)
    .executeTakeFirst();

describe("receiving Holidays' snapshots into Account's Copy of Country-years", () => {
  it("holds a Country-year it hasn't seen, with its Holidays", async () => {
    await receive(
      db,
      snapshot("Holidays changed", {
        country: "GB",
        year: 2031,
        version: 1,
        holidays: [christmas, standrews],
      }),
    );

    expect(await countryYear("GB", 2031)).toEqual({
      country: "GB",
      year: 2031,
      version: 1,
      holidays: [christmas, standrews],
    });
  });

  it("replaces a Country-year with a newer snapshot of it, Holidays announced too", async () => {
    await receive(
      db,
      snapshot("Holidays changed", {
        country: "IE",
        year: 2031,
        version: 1,
        holidays: [christmas, standrews],
      }),
    );

    await receive(
      db,
      snapshot("Holidays announced", {
        country: "IE",
        year: 2031,
        version: 2,
        holidays: [christmas],
      }),
    );

    expect(await countryYear("IE", 2031)).toEqual({
      country: "IE",
      year: 2031,
      version: 2,
      holidays: [christmas],
    });
  });

  it("ignores an older snapshot arriving after a newer one, or a repeat of the one it holds", async () => {
    await receive(
      db,
      snapshot("Holidays changed", {
        country: "NL",
        year: 2031,
        version: 3,
        holidays: [christmas],
      }),
    );

    await receive(
      db,
      snapshot("Holidays changed", {
        country: "NL",
        year: 2031,
        version: 2,
        holidays: [standrews],
      }),
    );
    await receive(
      db,
      snapshot("Holidays announced", {
        country: "NL",
        year: 2031,
        version: 3,
        holidays: [],
      }),
    );

    expect(await countryYear("NL", 2031)).toMatchObject({
      version: 3,
      holidays: [christmas],
    });
  });

  it("holds a Country-year whose snapshot has no Holidays, as the purge leaves one", async () => {
    await receive(
      db,
      snapshot("Holidays changed", {
        country: "DE",
        year: 2031,
        version: 1,
        holidays: [christmas],
      }),
    );

    await receive(
      db,
      snapshot("Holidays changed", {
        country: "DE",
        year: 2031,
        version: 2,
        holidays: [],
      }),
    );
    await receive(
      db,
      snapshot("Holidays announced", {
        country: "FR",
        year: 2031,
        version: 1,
        holidays: [],
      }),
    );

    expect(await countryYear("DE", 2031)).toEqual({
      country: "DE",
      year: 2031,
      version: 2,
      holidays: [],
    });
    expect(await countryYear("FR", 2031)).toEqual({
      country: "FR",
      year: 2031,
      version: 1,
      holidays: [],
    });
  });

  it("keeps each year of a Country apart", async () => {
    await receive(
      db,
      snapshot("Holidays changed", {
        country: "JP",
        year: 2031,
        version: 1,
        holidays: [christmas],
      }),
    );
    await receive(
      db,
      snapshot("Holidays changed", {
        country: "JP",
        year: 2032,
        version: 1,
        holidays: [],
      }),
    );

    expect(await countryYear("JP", 2031)).toMatchObject({
      holidays: [christmas],
    });
    expect(await countryYear("JP", 2032)).toMatchObject({ holidays: [] });
  });

  it("writes no Change, announces nothing and nudges nobody", async () => {
    const nudger = memoryNudger();
    const publisher = memoryPublisher();
    const counts = async () => ({
      history: await count("history"),
      outbox: await count("outbox"),
    });
    const before = await counts();

    await receiveNudging(
      db,
      snapshot("Holidays changed", {
        country: "ES",
        year: 2031,
        version: 1,
        holidays: [christmas],
      }),
      nudger,
      publisher,
    );

    expect(nudger.nudged).toEqual([]);
    expect(publisher.batches).toEqual([]);
    expect(await counts()).toEqual(before);
  });
});

const count = async (table: "history" | "outbox") =>
  Number(
    (
      await db
        .selectFrom(table)
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow()
    ).count,
  );

describe("an Operations team's Event", () => {
  it("clears the cached lists of its members before and after, unless it's announced", async () => {
    const cache = listCache(db);
    const fetched = new Date("2026-12-09T09:00:00Z");
    const list = (email: string) => ({
      email,
      relation: "can_view",
      type: "account",
    });
    const emails = ["left@team.test", "stays@team.test", "other@team.test"];
    const fetchedAts = () =>
      Promise.all(
        emails.map(async (email) => (await cache.get(list(email)))?.fetchedAt),
      );
    for (const email of emails) {
      await cache.put(list(email), { ids: ["x"], fetchedAt: fetched });
    }
    const event = (
      detailType: "Operations team changed" | "Operations team announced",
    ): ReceivedEvent => ({
      source: "poc.entities",
      detailType,
      detail: {
        id: "01KH0000000000000000000ET1",
        by,
        operationsTeam: {
          id: "01KH00000000000000000000T1",
          name: "UK Team",
          kind: "account",
          country: "GB",
          region: null,
          members: [{ email: "Stays@team.test" }],
          archived: false,
          version: 2,
          updatedAt: "2026-12-09T10:00:00.000Z",
          updatedBy: by,
        },
        before: {
          members: [{ email: "left@team.test" }, { email: "stays@team.test" }],
        },
      },
    });

    await receive(db, event("Operations team announced"));
    expect(await fetchedAts()).toEqual([fetched, fetched, fetched]);

    await receive(db, event("Operations team changed"));
    expect(await fetchedAts()).toEqual([new Date(0), new Date(0), fetched]);
  });
});
