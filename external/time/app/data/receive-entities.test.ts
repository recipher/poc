// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  EntitiesEvent,
  LegalEntityRecord,
  PayGroupRecord,
} from "@poc/events";
import type { ReceivedEvent } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "./receive.server.ts";

const db = await testDb<DB>();

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };
const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";

const legalEntity: LegalEntityRecord = {
  id: "01KH0000000000000000000EN1",
  legalName: "Acme Payroll Ltd",
  country: "GB",
  region: "GB-ENG",
  registrationNumber: "01234567",
  accountId: acme,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

const payGroup: PayGroupRecord = {
  id: "01KH0000000000000000000PG1",
  name: "Monthly",
  legalEntityId: legalEntity.id,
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

/** A hand-made Legal Entity Event, as Entities publishes it. */
function legalEntityEvent(
  detailType: Extract<EntitiesEvent["detailType"], `Legal Entity ${string}`>,
  changes: Partial<LegalEntityRecord> = {},
): ReceivedEvent {
  return {
    source: "poc.entities",
    detailType,
    detail: {
      id: eventId(),
      by,
      legalEntity: { ...legalEntity, ...changes },
    },
  } as ReceivedEvent;
}

/** A hand-made Pay group Event, as Entities publishes it. */
function payGroupEvent(
  detailType: Extract<EntitiesEvent["detailType"], `Pay group ${string}`>,
  changes: Partial<PayGroupRecord> = {},
): ReceivedEvent {
  return {
    source: "poc.entities",
    detailType,
    detail: { id: eventId(), by, payGroup: { ...payGroup, ...changes } },
  } as ReceivedEvent;
}

const legalEntityCopy = (id: string) =>
  db
    .selectFrom("legalEntityCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

const payGroupCopy = (id: string) =>
  db
    .selectFrom("payGroupCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

describe("receiving Entities' Legal Entity Events into Time's Copy", () => {
  it("adds a Legal Entity it hasn't seen, with the columns the Copy keeps", async () => {
    await receive(db, legalEntityEvent("Legal Entity added"));

    expect(await legalEntityCopy(legalEntity.id)).toEqual({
      id: legalEntity.id,
      legalName: "Acme Payroll Ltd",
      country: "GB",
      accountId: acme,
      closures: [],
      workedHolidays: [],
      archived: false,
      version: 1,
    });
  });

  it("keeps its Closures and Worked Holidays, a missing list as none", async () => {
    const id = "01KH0000000000000000000EN8";
    await receive(
      db,
      legalEntityEvent("Legal Entity added", {
        id,
        closures: [
          { date: "2026-12-24", name: "Christmas Eve" },
          { date: "2027-01-15" },
        ],
        workedHolidays: [{ date: "2026-12-28" }],
      }),
    );
    expect(await legalEntityCopy(id)).toMatchObject({
      closures: [
        { date: "2026-12-24", name: "Christmas Eve" },
        { date: "2027-01-15", name: null },
      ],
      workedHolidays: ["2026-12-28"],
    });

    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        id,
        closures: undefined,
        workedHolidays: undefined,
        version: 2,
      }),
    );

    expect(await legalEntityCopy(id)).toMatchObject({
      closures: [],
      workedHolidays: [],
      version: 2,
    });
  });

  it("keeps an Internal Legal Entity, with no Account", async () => {
    const id = "01KH0000000000000000000EN2";

    await receive(
      db,
      legalEntityEvent("Legal Entity added", { id, accountId: null }),
    );

    expect(await legalEntityCopy(id)).toMatchObject({ accountId: null });
  });

  it("applies a higher version, and ignores an older one or a repeat", async () => {
    const id = "01KH0000000000000000000EN3";
    await receive(db, legalEntityEvent("Legal Entity added", { id }));
    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        id,
        legalName: "Acme Payroll Group Ltd",
        version: 3,
      }),
    );

    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        id,
        legalName: "Acme Late Ltd",
        version: 2,
      }),
    );
    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        id,
        legalName: "Acme Repeat Ltd",
        version: 3,
      }),
    );

    expect(await legalEntityCopy(id)).toMatchObject({
      legalName: "Acme Payroll Group Ltd",
      version: 3,
    });
  });

  it("applies a changed before its added, which arrives late and changes nothing", async () => {
    const id = "01KH0000000000000000000EN4";

    await receive(
      db,
      legalEntityEvent("Legal Entity changed", {
        id,
        legalName: "Renamed Ltd",
        version: 2,
      }),
    );
    await receive(db, legalEntityEvent("Legal Entity added", { id }));

    expect(await legalEntityCopy(id)).toMatchObject({
      legalName: "Renamed Ltd",
      version: 2,
    });
  });

  it("keeps an Archived Legal Entity, and Restores it", async () => {
    const id = "01KH0000000000000000000EN5";
    await receive(db, legalEntityEvent("Legal Entity added", { id }));

    await receive(
      db,
      legalEntityEvent("Legal Entity archived", {
        id,
        archived: true,
        version: 2,
      }),
    );
    expect(await legalEntityCopy(id)).toMatchObject({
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
    expect(await legalEntityCopy(id)).toMatchObject({
      archived: false,
      version: 3,
    });
  });

  it("fills the Copy from Legal Entity announced", async () => {
    const id = "01KH0000000000000000000EN6";

    await receive(
      db,
      legalEntityEvent("Legal Entity announced", { id, version: 4 }),
    );

    expect(await legalEntityCopy(id)).toMatchObject({ version: 4 });
  });
});

describe("receiving Entities' Pay group Events into Time's Copy", () => {
  it("adds a Pay group it hasn't seen, with the columns the Copy keeps", async () => {
    await receive(db, payGroupEvent("Pay group added"));

    expect(await payGroupCopy(payGroup.id)).toEqual({
      id: payGroup.id,
      name: "Monthly",
      legalEntityId: legalEntity.id,
      archived: false,
      version: 1,
    });
  });

  it("applies a higher version, and ignores an older one or a repeat", async () => {
    const id = "01KH0000000000000000000PG2";
    await receive(db, payGroupEvent("Pay group added", { id }));
    await receive(
      db,
      payGroupEvent("Pay group changed", { id, name: "Weekly", version: 3 }),
    );

    await receive(
      db,
      payGroupEvent("Pay group changed", { id, name: "Late", version: 2 }),
    );
    await receive(
      db,
      payGroupEvent("Pay group changed", { id, name: "Repeat", version: 3 }),
    );

    expect(await payGroupCopy(id)).toMatchObject({
      name: "Weekly",
      version: 3,
    });
  });

  it("keeps an Archived Pay group, and Restores it", async () => {
    const id = "01KH0000000000000000000PG3";
    await receive(db, payGroupEvent("Pay group added", { id }));

    await receive(
      db,
      payGroupEvent("Pay group archived", { id, archived: true, version: 2 }),
    );
    expect(await payGroupCopy(id)).toMatchObject({
      archived: true,
      version: 2,
    });

    await receive(
      db,
      payGroupEvent("Pay group restored", { id, archived: false, version: 3 }),
    );
    expect(await payGroupCopy(id)).toMatchObject({
      archived: false,
      version: 3,
    });
  });

  it("fills the Copy from Pay group announced", async () => {
    const id = "01KH0000000000000000000PG4";

    await receive(db, payGroupEvent("Pay group announced", { id, version: 5 }));

    expect(await payGroupCopy(id)).toMatchObject({ version: 5 });
  });
});

describe("Entities' Events and Time's cached lists", () => {
  const cache = listCache(db);
  const key = (email: string) => ({
    email,
    relation: "can_view",
    type: "worker",
  });
  const fetched = new Date("2026-12-09T09:00:00Z");
  /** Acme's Owner and members, from the seed. */
  const acmeUsers = [
    "priyashah@recipher.co.uk",
    "paulagrant@recipher.co.uk",
    "wendycole@recipher.co.uk",
  ];

  it("clears nothing: who may see a Worker doesn't hang on a Legal Entity or Pay group", async () => {
    for (const email of acmeUsers) {
      await cache.put(key(email), { ids: ["x"], fetchedAt: fetched });
    }

    await receive(
      db,
      legalEntityEvent("Legal Entity archived", {
        id: "01KH0000000000000000000EN7",
        archived: true,
        version: 2,
      }),
    );
    await receive(
      db,
      payGroupEvent("Pay group archived", {
        id: "01KH0000000000000000000PG5",
        archived: true,
        version: 2,
      }),
    );

    for (const email of acmeUsers) {
      expect((await cache.get(key(email)))?.fetchedAt).toEqual(fetched);
    }
  });
});

describe("an Operations team's Event", () => {
  it("clears the cached lists of its members before and after, unless it's announced", async () => {
    const cache = listCache(db);
    const fetched = new Date("2026-12-09T09:00:00Z");
    const list = (email: string) => ({
      email,
      relation: "covered_by_hr",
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
