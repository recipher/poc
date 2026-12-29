// @vitest-environment node
import { testDb } from "@poc/db/testing";
import {
  legalEntityAnnouncedDetailType,
  legalEntityDetailTypes,
  type LegalEntityRecord,
  payGroupAnnouncedDetailType,
  payGroupDetailTypes,
  type PayGroupRecord,
} from "@poc/events";
import { memoryPublisher, type ReceivedEvent } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import { fakeWriter } from "@poc/fga/testing";
import { memoryNudger, type Nudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive as receiveWith } from "./receive.server.ts";

const db = await testDb<DB>();

/** `receive`, publishing to memory, nudging `nudger`. */
const receive = (
  db: Kysely<DB>,
  event: ReceivedEvent,
  nudger: Nudger = memoryNudger(),
) => receiveWith(db, event, nudger, memoryPublisher(), fakeWriter());

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

const recipherLtd: LegalEntityRecord = {
  id: "01KH00000000000000000000L1",
  legalName: "Recipher Ltd",
  country: "GB",
  region: null,
  registrationNumber: "09876543",
  accountId: null,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

const monthly: PayGroupRecord = {
  id: "01KH00000000000000000000P1",
  name: "Monthly salaried",
  legalEntityId: recipherLtd.id,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

let events = 0;
const eventId = () => {
  events += 1;
  return `01KH0000000000000000000E${String(events).padStart(2, "0")}`;
};

type LegalEntityDetailType =
  | (typeof legalEntityDetailTypes)[keyof typeof legalEntityDetailTypes]
  | typeof legalEntityAnnouncedDetailType;
type PayGroupDetailType =
  | (typeof payGroupDetailTypes)[keyof typeof payGroupDetailTypes]
  | typeof payGroupAnnouncedDetailType;

function legalEntityEvent(
  detailType: LegalEntityDetailType,
  legalEntity: Partial<LegalEntityRecord> = {},
): ReceivedEvent {
  return {
    source: "poc.entities",
    detailType,
    detail: {
      id: eventId(),
      by,
      legalEntity: { ...recipherLtd, ...legalEntity },
    },
  } as ReceivedEvent;
}

function payGroupEvent(
  detailType: PayGroupDetailType,
  payGroup: Partial<PayGroupRecord> = {},
): ReceivedEvent {
  return {
    source: "poc.entities",
    detailType,
    detail: { id: eventId(), by, payGroup: { ...monthly, ...payGroup } },
  } as ReceivedEvent;
}

const legalEntityCopyOf = (id: string) =>
  db
    .selectFrom("legalEntityCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

const payGroupCopyOf = (id: string) =>
  db
    .selectFrom("payGroupCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

/** A fresh ULID-shaped id for each test, so tests don't share rows. */
let ids = 0;
const freshId = (prefix: "L" | "P") => {
  ids += 1;
  return `01KH000000000000000000${prefix}${String(ids).padStart(3, "0")}`;
};

describe("receiving Entities' Legal Entity Events into Worker's Copy", () => {
  it("adds an Internal Legal Entity it hasn't seen, with no Account", async () => {
    const id = freshId("L");

    await receive(db, legalEntityEvent("Legal Entity added", { id }));

    expect(await legalEntityCopyOf(id)).toEqual({
      id,
      legalName: "Recipher Ltd",
      country: "GB",
      accountId: null,
      archived: false,
      version: 1,
    });
  });

  it("adds one belonging to an Account, with its Account", async () => {
    const id = freshId("L");
    const accountId = "01KH00000000000000000000A1";

    await receive(
      db,
      legalEntityEvent("Legal Entity added", {
        id,
        legalName: "Acme Construction Ltd",
        accountId,
      }),
    );

    expect(await legalEntityCopyOf(id)).toMatchObject({
      legalName: "Acme Construction Ltd",
      accountId,
    });
  });

  it.each([
    [legalEntityDetailTypes.changed, false],
    [legalEntityDetailTypes.archived, true],
    [legalEntityDetailTypes.restored, false],
    [legalEntityAnnouncedDetailType, true],
  ] as const)(
    "applies %s at a higher version, Archived rows included",
    async (detailType, archived) => {
      const id = freshId("L");
      await receive(db, legalEntityEvent("Legal Entity added", { id }));

      await receive(
        db,
        legalEntityEvent(detailType, {
          id,
          legalName: "Recipher Group Ltd",
          country: "IE",
          archived,
          version: 2,
        }),
      );

      expect(await legalEntityCopyOf(id)).toEqual({
        id,
        legalName: "Recipher Group Ltd",
        country: "IE",
        accountId: null,
        archived,
        version: 2,
      });
    },
  );

  it("changes nothing for a duplicate, or an older version arriving late", async () => {
    const id = freshId("L");
    const changed = legalEntityEvent("Legal Entity changed", {
      id,
      legalName: "Recipher Two Ltd",
      version: 2,
    });
    await receive(db, changed);

    await receive(db, changed);
    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        id,
        legalName: "Something else",
        version: 2,
      }),
    );
    await receive(db, legalEntityEvent("Legal Entity added", { id }));

    expect(await legalEntityCopyOf(id)).toMatchObject({
      legalName: "Recipher Two Ltd",
      version: 2,
    });
  });
});

describe("receiving Entities' Pay group Events into Worker's Copy", () => {
  it("adds a Pay group it hasn't seen", async () => {
    const id = freshId("P");

    await receive(db, payGroupEvent("Pay group added", { id }));

    expect(await payGroupCopyOf(id)).toEqual({
      id,
      name: "Monthly salaried",
      legalEntityId: recipherLtd.id,
      archived: false,
      version: 1,
    });
  });

  it.each([
    [payGroupDetailTypes.changed, false],
    [payGroupDetailTypes.archived, true],
    [payGroupDetailTypes.restored, false],
    [payGroupAnnouncedDetailType, true],
  ] as const)(
    "applies %s at a higher version, Archived rows included",
    async (detailType, archived) => {
      const id = freshId("P");
      await receive(db, payGroupEvent("Pay group added", { id }));

      await receive(
        db,
        payGroupEvent(detailType, {
          id,
          name: "Monthly",
          archived,
          version: 2,
        }),
      );

      expect(await payGroupCopyOf(id)).toEqual({
        id,
        name: "Monthly",
        legalEntityId: recipherLtd.id,
        archived,
        version: 2,
      });
    },
  );

  it("changes nothing for a duplicate, or an older version arriving late", async () => {
    const id = freshId("P");
    const changed = payGroupEvent("Pay group changed", {
      id,
      name: "Weekly",
      version: 3,
    });
    await receive(db, changed);

    await receive(db, changed);
    await receive(
      db,
      payGroupEvent("Pay group announced", {
        id,
        name: "Something else",
        version: 3,
      }),
    );
    await receive(
      db,
      payGroupEvent("Pay group archived", { id, archived: true, version: 2 }),
    );

    expect(await payGroupCopyOf(id)).toMatchObject({
      name: "Weekly",
      archived: false,
      version: 3,
    });
  });
});

describe("ignoring Entities' other Events", () => {
  it("ignores an Event from Entities that isn't about a Legal Entity or a Pay group", async () => {
    const nudger = memoryNudger();
    const before = {
      legalEntities: await db
        .selectFrom("legalEntityCopies")
        .selectAll()
        .execute(),
      payGroups: await db.selectFrom("payGroupCopies").selectAll().execute(),
    };

    // An Event Entities might announce one day about something Worker
    // keeps no Copy of, reaching `receive` under Entities' source.
    await receive(
      db,
      {
        source: "poc.entities",
        detailType: "Payroll provider added",
        detail: { id: eventId(), by },
      } as unknown as ReceivedEvent,
      nudger,
    );

    expect({
      legalEntities: await db
        .selectFrom("legalEntityCopies")
        .selectAll()
        .execute(),
      payGroups: await db.selectFrom("payGroupCopies").selectAll().execute(),
    }).toEqual(before);
    expect(nudger.nudged).toEqual([]);
  });
});

describe("nudging Worker's pages once a Copy of Entities' has changed", () => {
  it("sends one legal-entity Nudge on Worker's topic for each change to the Copy of Legal Entities", async () => {
    const id = freshId("L");
    const nudger = memoryNudger();

    await receive(db, legalEntityEvent("Legal Entity added", { id }), nudger);
    await receive(
      db,
      legalEntityEvent("Legal Entity archived", {
        id,
        archived: true,
        version: 2,
      }),
      nudger,
    );

    expect(nudger.nudged).toEqual([
      { app: "worker", nudge: { kind: "legal-entity", id } },
      { app: "worker", nudge: { kind: "legal-entity", id } },
    ]);
  });

  it("sends one pay-group Nudge on Worker's topic for each change to the Copy of Pay groups", async () => {
    const id = freshId("P");
    const nudger = memoryNudger();

    await receive(db, payGroupEvent("Pay group added", { id }), nudger);
    await receive(
      db,
      payGroupEvent("Pay group changed", { id, name: "Monthly", version: 2 }),
      nudger,
    );

    expect(nudger.nudged).toEqual([
      { app: "worker", nudge: { kind: "pay-group", id } },
      { app: "worker", nudge: { kind: "pay-group", id } },
    ]);
  });

  it("sends none for a duplicate or stale Event", async () => {
    const legalEntityId = freshId("L");
    const payGroupId = freshId("P");
    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        id: legalEntityId,
        version: 2,
      }),
    );
    await receive(
      db,
      payGroupEvent("Pay group changed", { id: payGroupId, version: 2 }),
    );
    const nudger = memoryNudger();

    await receive(
      db,
      legalEntityEvent("Legal Entity announced", {
        id: legalEntityId,
        version: 2,
      }),
      nudger,
    );
    await receive(
      db,
      payGroupEvent("Pay group added", { id: payGroupId }),
      nudger,
    );

    expect(nudger.nudged).toEqual([]);
  });

  it("still updates the Copy, and doesn't throw, when the Nudge fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = freshId("P");

    await receive(
      db,
      payGroupEvent("Pay group added", { id, name: "Unnudged" }),
      memoryNudger({ throws: new Error("IoT is down") }),
    );

    expect(await payGroupCopyOf(id)).toMatchObject({ name: "Unnudged" });
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe("an Operations team's Event", () => {
  it("clears the cached lists of its members before and after, unless it's announced", async () => {
    const cache = listCache(db);
    const fetched = new Date("2026-12-09T09:00:00Z");
    const list = (email: string) => ({
      email,
      relation: "can_view",
      type: "worker",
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
          kind: "hr",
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
