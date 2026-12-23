// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import { ukPayrollTeam } from "../test/operations-teams.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases add, edit, Archive and restore Pay groups, so announcing them
// gets its own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const iso = expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/);

let publisher = memoryPublisher<EntitiesEvent>();
let data = createEntitiesData(db, alice, publisher);

beforeEach(() => {
  publisher = memoryPublisher<EntitiesEvent>();
  data = createEntitiesData(db, alice, publisher);
});

/** What's left in the outbox. */
async function outbox() {
  return db
    .selectFrom("outbox")
    .select(["source", "detailType", "detail"])
    .orderBy("id")
    .execute();
}

/** Adds an Internal Legal Entity with no Pay group, returning its id. */
async function addLegalEntity() {
  const id = newId();
  await owner
    .insertInto("legalEntities")
    .values({
      id,
      legalName: `Payroll ${id} Ltd`,
      country: "GB",
      registrationNumber: null,
      accountId: null,
      payrollProviderId: recipherPayroll,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

/** Adds a Pay group named `name` to the Legal Entity, through the App. */
async function added(legalEntityId: string, name = "Monthly") {
  const result = await data.addPayGroup(legalEntityId, {
    ...monthlyPayGroup,
    name,
  });
  if (!result.ok) throw new Error(`Couldn't add: ${result.failure}`);
  return result.value.id;
}

describe("announcing Pay groups", () => {
  it("announces an added Pay group at version 1", async () => {
    const legalEntityId = await addLegalEntity();

    const id = await added(legalEntityId, "Weekly staff");

    expect(publisher.published).toEqual([
      {
        source: "poc.entities",
        detailType: "Pay group added",
        detail: {
          id: ulid,
          by: alice,
          payGroup: {
            id,
            name: "Weekly staff",
            legalEntityId,
            payrollProviderId: null,
            frequency: "monthly",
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

  it("announces an edit with the changed fields' before", async () => {
    const legalEntityId = await addLegalEntity();
    const id = await added(legalEntityId);

    await data.editPayGroup(legalEntityId, id, {
      ...monthlyPayGroup,
      name: "Monthly staff",
    });

    expect(publisher.published.at(-1)).toEqual({
      source: "poc.entities",
      detailType: "Pay group changed",
      detail: {
        id: ulid,
        by: alice,
        payGroup: {
          id,
          name: "Monthly staff",
          legalEntityId,
          payrollProviderId: null,
          frequency: "monthly",
          archived: false,
          version: 2,
          updatedAt: iso,
          updatedBy: alice,
        },
        before: { name: "Monthly" },
      },
    });
  });

  it("announces an edit of only what its Event doesn't carry, with no before", async () => {
    const legalEntityId = await addLegalEntity();
    const id = await added(legalEntityId);

    await data.editPayGroup(legalEntityId, id, {
      ...monthlyPayGroup,
      rule: { kind: "days-before-end", days: 2 },
    });

    expect(publisher.published.at(-1)).toEqual({
      source: "poc.entities",
      detailType: "Pay group changed",
      detail: {
        id: ulid,
        by: alice,
        payGroup: expect.objectContaining({ id, name: "Monthly", version: 2 }),
      },
    });
  });

  it("announces its own Payroll provider, none when it follows its Legal Entity's, with its before", async () => {
    const legalEntityId = await addLegalEntity();
    const id = await added(legalEntityId);

    await data.editPayGroup(legalEntityId, id, {
      ...monthlyPayGroup,
      payrollProviderId: recipherPayroll,
    });

    expect(publisher.published.at(-1)!.detail).toMatchObject({
      payGroup: { id, payrollProviderId: recipherPayroll, version: 2 },
      before: { payrollProviderId: null },
    });
  });

  it("announces nothing for a save that changes nothing", async () => {
    const legalEntityId = await addLegalEntity();
    const id = await added(legalEntityId);
    const batches = publisher.batches.length;

    await data.editPayGroup(legalEntityId, id, monthlyPayGroup);

    expect(publisher.batches).toHaveLength(batches);
    expect(await outbox()).toEqual([]);
  });

  it("announces an Archive and a restore", async () => {
    const legalEntityId = await addLegalEntity();
    const id = await added(legalEntityId);
    await added(legalEntityId, "Weekly");

    await data.archivePayGroup(legalEntityId, id);
    await data.restorePayGroup(legalEntityId, id);

    expect(
      publisher.published.slice(-2).map(({ detailType, detail }) => ({
        detailType,
        payGroup: "payGroup" in detail ? detail.payGroup : undefined,
        before: "before" in detail ? detail.before : undefined,
      })),
    ).toEqual([
      {
        detailType: "Pay group archived",
        payGroup: {
          id,
          name: "Monthly",
          legalEntityId,
          payrollProviderId: null,
          frequency: "monthly",
          archived: true,
          version: 2,
          updatedAt: iso,
          updatedBy: alice,
        },
        before: { archived: false },
      },
      {
        detailType: "Pay group restored",
        payGroup: {
          id,
          name: "Monthly",
          legalEntityId,
          payrollProviderId: null,
          frequency: "monthly",
          archived: false,
          version: 3,
          updatedAt: iso,
          updatedBy: alice,
        },
        before: { archived: true },
      },
    ]);
  });

  it("announces nothing for an Archive of an Archived one, a restore of a live one, or a refused Archive", async () => {
    const legalEntityId = await addLegalEntity();
    const id = await added(legalEntityId);
    const weekly = await added(legalEntityId, "Weekly");
    await data.archivePayGroup(legalEntityId, weekly);
    const batches = publisher.batches.length;

    await data.archivePayGroup(legalEntityId, weekly);
    await data.restorePayGroup(legalEntityId, id);
    // Its last open Pay group.
    expect(await data.archivePayGroup(legalEntityId, id)).toMatchObject({
      failure: "lastOpenPayGroup",
    });

    expect(publisher.batches).toHaveLength(batches);
    expect(await outbox()).toEqual([]);
  });

  it("announces a new Legal Entity's first Pay group after the Legal Entity", async () => {
    const result = await data.addLegalEntity({
      belongsTo: "internal",
      legalName: "Recipher Pay GmbH",
      country: "DE",
      region: null,
      registrationNumber: null,
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
      firstPayGroup: { ...monthlyPayGroup, name: "Monthly salaried" },
    });
    if (!result.ok) throw new Error(result.failure);
    const [payGroup] = await data.listPayGroups(result.value.id);

    expect(publisher.published.map(({ detailType }) => detailType)).toEqual([
      "Legal Entity added",
      "Pay group added",
    ]);
    expect(publisher.published[1]!.detail).toEqual({
      id: ulid,
      by: alice,
      payGroup: {
        id: payGroup!.id,
        name: "Monthly salaried",
        legalEntityId: result.value.id,
        payrollProviderId: null,
        frequency: "monthly",
        archived: false,
        version: 1,
        updatedAt: iso,
        updatedBy: alice,
      },
    });
  });

  it("announces nothing for a write that rolls back", async () => {
    const legalEntityId = await addLegalEntity();
    const id = await added(legalEntityId);
    await added(legalEntityId, "Weekly");
    const batches = publisher.batches.length;

    expect(
      await data.addPayGroup(legalEntityId, {
        ...monthlyPayGroup,
        name: "weekly",
      }),
    ).toMatchObject({ failure: "nameTaken" });
    expect(
      await data.editPayGroup(legalEntityId, id, {
        ...monthlyPayGroup,
        name: "WEEKLY",
      }),
    ).toMatchObject({ failure: "nameTaken" });

    expect(publisher.batches).toHaveLength(batches);
    expect(await outbox()).toEqual([]);
  });
});
