// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { ukPayrollTeam } from "../test/operations-teams.ts";

// The cases add, edit, Archive and restore Legal Entities, so announcing
// gets its own database.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const iso = expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/);

const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";

let publisher = memoryPublisher<EntitiesEvent>();
let data = createEntitiesData(db, alice, publisher);

beforeEach(() => {
  publisher = memoryPublisher<EntitiesEvent>();
  data = createEntitiesData(db, alice, publisher);
});

/** The Legal Entity Events published, leaving out Pay groups'. */
function legalEntityEvents() {
  return publisher.published.filter(
    (event) => "legalEntity" in event.detail,
  ) as Extract<EntitiesEvent, { detail: { legalEntity: unknown } }>[];
}

/** What's left in the outbox, by detail-type. */
async function outbox() {
  return db
    .selectFrom("outbox")
    .select(["source", "detailType", "detail"])
    .orderBy("id")
    .execute();
}

/** Adds an Account's Legal Entity, for the cases that change one. */
async function added(registrationNumber: string | null = null) {
  const result = await data.addLegalEntity({
    belongsTo: acme,
    legalName: "Acme Construction GmbH",
    country: "DE",
    region: null,
    registrationNumber,
    payrollProviderId: recipherPayroll,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: monthlyPayGroup,
  });
  if (!result.ok) throw new Error(`Couldn't add: ${result.failure}`);
  return result.value.id;
}

describe("announcing Legal Entities", () => {
  it("announces an added Legal Entity, whole, at version 1", async () => {
    const result = await data.addLegalEntity({
      belongsTo: "internal",
      legalName: "Recipher GmbH",
      country: "DE",
      region: null,
      registrationNumber: "HRB 12345",
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
      firstPayGroup: monthlyPayGroup,
    });
    if (!result.ok) throw new Error(result.failure);

    expect(publisher.published.map(({ detailType }) => detailType)).toEqual([
      "Legal Entity added",
      // Its first Pay group's, after it.
      "Pay group added",
    ]);
    expect(legalEntityEvents()).toEqual([
      {
        source: "poc.entities",
        detailType: "Legal Entity added",
        detail: {
          id: ulid,
          by: alice,
          legalEntity: {
            id: result.value.id,
            legalName: "Recipher GmbH",
            country: "DE",
            region: null,
            registrationNumber: "HRB 12345",
            accountId: null,
            closures: [],
            workedHolidays: [],
            operationsTeamId: ukPayrollTeam,
            payrollProviderId: recipherPayroll,
            archived: false,
            version: 1,
            updatedAt: iso,
            updatedBy: alice,
          },
        },
      },
    ]);
    expect(await outbox()).toEqual([]);
  });

  it("announces an edit, whole, with the changed fields' before", async () => {
    const id = await added();

    await data.editLegalEntity(id, {
      legalName: "Acme Bau GmbH",
      country: "DE",
      region: "DE-BE",
      registrationNumber: "HRB 99",
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
    });

    expect(legalEntityEvents().at(-1)).toEqual({
      source: "poc.entities",
      detailType: "Legal Entity changed",
      detail: {
        id: ulid,
        by: alice,
        legalEntity: {
          id,
          legalName: "Acme Bau GmbH",
          country: "DE",
          region: "DE-BE",
          registrationNumber: "HRB 99",
          accountId: acme,
          closures: [],
          workedHolidays: [],
          operationsTeamId: ukPayrollTeam,
          payrollProviderId: recipherPayroll,
          archived: false,
          version: 2,
          updatedAt: iso,
          updatedBy: alice,
        },
        before: {
          legalName: "Acme Construction GmbH",
          region: null,
          registrationNumber: null,
        },
      },
    });
  });

  it("announces nothing for a save that changes nothing", async () => {
    const id = await added("HRB 7");
    const batches = publisher.batches.length;

    await data.editLegalEntity(id, {
      legalName: "Acme Construction GmbH",
      country: "DE",
      region: null,
      registrationNumber: "HRB 7",
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
    });

    expect(publisher.batches).toHaveLength(batches);
  });

  it("announces an Archive and a restore, each whole", async () => {
    const id = await added();

    await data.archiveLegalEntity(id);
    await data.restoreLegalEntity(id);

    expect(
      legalEntityEvents()
        .slice(-2)
        .map(({ detailType, detail }) => ({
          detailType,
          archived: detail.legalEntity.archived,
          version: detail.legalEntity.version,
          legalName: detail.legalEntity.legalName,
          before: detail.before,
        })),
    ).toEqual([
      {
        detailType: "Legal Entity archived",
        archived: true,
        version: 2,
        legalName: "Acme Construction GmbH",
        before: { archived: false },
      },
      {
        detailType: "Legal Entity restored",
        archived: false,
        version: 3,
        legalName: "Acme Construction GmbH",
        before: { archived: true },
      },
    ]);
  });

  it("announces nothing for an Archive of an Archived one, or a restore of a live one", async () => {
    const id = await added();
    await data.restoreLegalEntity(id);
    await data.archiveLegalEntity(id);
    const announced = publisher.batches.length;

    await data.archiveLegalEntity(id);

    expect(publisher.batches).toHaveLength(announced);
    expect(publisher.published.map(({ detailType }) => detailType)).toEqual([
      "Legal Entity added",
      "Pay group added",
      "Legal Entity archived",
    ]);
  });

  it("keeps an Event the Bus refuses in the outbox, and the write stands", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const refusing = memoryPublisher<EntitiesEvent>({
      throws: new Error("The Bus is down"),
    });
    const refused = createEntitiesData(db, alice, refusing);

    const result = await refused.addLegalEntity({
      belongsTo: "internal",
      legalName: "Recipher Inc",
      country: "US",
      region: null,
      registrationNumber: null,
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
      firstPayGroup: monthlyPayGroup,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await outbox()).toEqual([
      {
        source: "poc.entities",
        detailType: "Legal Entity added",
        detail: expect.objectContaining({
          legalEntity: expect.objectContaining({
            id: result.value.id,
            legalName: "Recipher Inc",
          }),
        }),
      },
      expect.objectContaining({ detailType: "Pay group added" }),
    ]);

    // The next write's drain publishes them.
    await data.archiveLegalEntity(result.value.id);
    expect(publisher.published.map(({ detailType }) => detailType)).toEqual([
      "Legal Entity added",
      "Pay group added",
      "Legal Entity archived",
    ]);
    expect(await outbox()).toEqual([]);
    expect(error).toHaveBeenCalledWith(
      "Couldn't publish the outbox after a write; the sweep will.",
      new Error("The Bus is down"),
    );
  });

  it("announces nothing for a write it refuses", async () => {
    const result = await data.addLegalEntity({
      belongsTo: "internal",
      legalName: "Recipher Taken",
      country: "GB",
      region: null,
      // Recipher Ltd's, as the seed holds it.
      registrationNumber: "09876543",
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
      firstPayGroup: monthlyPayGroup,
    });

    expect(result).toMatchObject({ failure: "registrationNumberTaken" });
    expect(publisher.batches).toEqual([]);
    expect(await outbox()).toEqual([]);
  });
});

describe("announcing a Legal Entity's Closures and Worked Holidays", () => {
  /** The last Legal Entity Event published. */
  const lastEvent = () => legalEntityEvents().at(-1);

  it("announces an added Closure, whole, with both lists after the write and the Closures' before", async () => {
    const id = await added();
    const party = { party: "legalEntity", id } as const;

    await data.addClosure(party, { date: "2026-12-24", name: "Christmas Eve" });

    expect(lastEvent()).toEqual({
      source: "poc.entities",
      detailType: "Legal Entity changed",
      detail: {
        id: ulid,
        by: alice,
        legalEntity: {
          id,
          legalName: "Acme Construction GmbH",
          country: "DE",
          region: null,
          registrationNumber: null,
          accountId: acme,
          closures: [{ date: "2026-12-24", name: "Christmas Eve" }],
          workedHolidays: [],
          operationsTeamId: ukPayrollTeam,
          payrollProviderId: recipherPayroll,
          archived: false,
          version: 2,
          updatedAt: iso,
          updatedBy: alice,
        },
        before: { closures: [] },
      },
    });
    expect(await outbox()).toEqual([]);
  });

  it("announces a removed Closure, with the Closures it had as before", async () => {
    const id = await added();
    const party = { party: "legalEntity", id } as const;
    await data.addClosure(party, { date: "2026-12-31", name: "" });
    await data.addClosure(party, { date: "2026-12-24", name: "Christmas Eve" });
    await data.addWorkedHoliday(party, "2026-12-26");

    await data.removeClosure(party, "2026-12-24");

    expect(lastEvent()).toMatchObject({
      detailType: "Legal Entity changed",
      detail: {
        legalEntity: {
          closures: [{ date: "2026-12-31", name: null }],
          workedHolidays: [{ date: "2026-12-26" }],
          version: 5,
        },
        before: {
          closures: [
            { date: "2026-12-24", name: "Christmas Eve" },
            { date: "2026-12-31", name: null },
          ],
        },
      },
    });
  });

  it("announces an added and a removed Worked Holiday, with the Worked Holidays' before", async () => {
    const id = await added();
    const party = { party: "legalEntity", id } as const;
    await data.addClosure(party, { date: "2026-12-24", name: null });

    await data.addWorkedHoliday(party, "2026-12-26");
    const addedEvent = lastEvent();
    await data.removeWorkedHoliday(party, "2026-12-26");

    expect(addedEvent).toMatchObject({
      detailType: "Legal Entity changed",
      detail: {
        legalEntity: {
          closures: [{ date: "2026-12-24", name: null }],
          workedHolidays: [{ date: "2026-12-26" }],
          version: 3,
        },
        before: { workedHolidays: [] },
      },
    });
    expect(lastEvent()).toMatchObject({
      detailType: "Legal Entity changed",
      detail: {
        legalEntity: {
          closures: [{ date: "2026-12-24", name: null }],
          workedHolidays: [],
          version: 4,
        },
        before: { workedHolidays: [{ date: "2026-12-26" }] },
      },
    });
  });

  it("announces nothing for a day write it refuses", async () => {
    const id = await added();
    const party = { party: "legalEntity", id } as const;
    await data.addClosure(party, { date: "2026-12-24", name: null });
    await data.addWorkedHoliday(party, "2026-12-26");
    const announced = publisher.batches.length;

    const refusals = [
      await data.addClosure(party, { date: "2026-12-24", name: null }),
      await data.addClosure(party, { date: "2026-12-26", name: null }),
      await data.removeClosure(party, "2026-12-31"),
      await data.addWorkedHoliday(party, "2026-12-26"),
      await data.addWorkedHoliday(party, "2026-12-24"),
      await data.removeWorkedHoliday(party, "2026-12-28"),
    ];
    await data.archiveLegalEntity(id);
    const afterArchive = publisher.batches.length;
    refusals.push(
      await data.addClosure(party, { date: "2026-12-30", name: null }),
    );

    expect(refusals.map((result) => result.ok)).toEqual(
      refusals.map(() => false),
    );
    expect(afterArchive).toBe(announced + 1);
    expect(publisher.batches).toHaveLength(afterArchive);
    expect(await outbox()).toEqual([]);
  });

  it("keeps a day write's Event the Bus refuses in the outbox, and the write stands", async () => {
    const id = await added();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const refused = createEntitiesData(
      db,
      alice,
      memoryPublisher<EntitiesEvent>({ throws: new Error("The Bus is down") }),
    );

    const result = await refused.addClosure(
      { party: "legalEntity", id },
      { date: "2026-12-24", name: null },
    );

    expect(result.ok).toBe(true);
    expect(await outbox()).toEqual([
      {
        source: "poc.entities",
        detailType: "Legal Entity changed",
        detail: expect.objectContaining({
          legalEntity: expect.objectContaining({
            id,
            closures: [{ date: "2026-12-24", name: null }],
          }),
          before: { closures: [] },
        }),
      },
    ]);

    // The next write's drain publishes it.
    await data.removeClosure({ party: "legalEntity", id }, "2026-12-24");
    expect(await outbox()).toEqual([]);
  });

  it("announces nothing for a Payroll provider's day writes", async () => {
    const party = { party: "payrollProvider", id: recipherPayroll } as const;

    const writes = [
      await data.addClosure(party, { date: "2027-12-24", name: null }),
      await data.removeClosure(party, "2027-12-24"),
      await data.addWorkedHoliday(party, "2027-12-28"),
      await data.removeWorkedHoliday(party, "2027-12-28"),
    ];

    expect(writes.map((result) => result.ok)).toEqual([true, true, true, true]);
    expect(publisher.batches).toEqual([]);
    expect(await outbox()).toEqual([]);
  });

  it("carries the lists in an edit, an Archive and a restore", async () => {
    const id = await added();
    const party = { party: "legalEntity", id } as const;
    await data.addClosure(party, { date: "2026-12-24", name: "Christmas Eve" });
    await data.addWorkedHoliday(party, "2026-12-26");

    await data.editLegalEntity(id, {
      legalName: "Acme Bau GmbH",
      country: "DE",
      region: null,
      registrationNumber: null,
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
    });
    await data.archiveLegalEntity(id);
    await data.restoreLegalEntity(id);

    expect(
      legalEntityEvents()
        .slice(-3)
        .map(({ detailType, detail }) => ({
          detailType,
          closures: detail.legalEntity.closures,
          workedHolidays: detail.legalEntity.workedHolidays,
          before: detail.before,
        })),
    ).toEqual(
      [
        {
          detailType: "Legal Entity changed",
          before: { legalName: "Acme Construction GmbH" },
        },
        { detailType: "Legal Entity archived", before: { archived: false } },
        { detailType: "Legal Entity restored", before: { archived: true } },
      ].map((event) => ({
        ...event,
        closures: [{ date: "2026-12-24", name: "Christmas Eve" }],
        workedHolidays: [{ date: "2026-12-26" }],
      })),
    );
  });
});
