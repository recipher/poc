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
