// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { addChange } from "@poc/history";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import {
  payGroupChangeFields,
  payDateStructureColumnsOf,
} from "./pay-groups.server.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { ukPayrollTeam } from "../test/operations-teams.ts";

// The cases add Legal Entities, Pay groups and their Changes, so they get
// their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

/** Adds an Internal Legal Entity, with its Added Change, returning its id. */
async function addLegalEntity(legalName: string) {
  const added = await data.addLegalEntity({
    belongsTo: "internal",
    legalName,
    country: "DE",
    region: null,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: monthlyPayGroup,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

/**
 * Gives the Legal Entity `legalEntityId` a Monthly Pay group named `name`,
 * with its Added Change by System, returning its id.
 */
async function addPayGroup(legalEntityId: string, name: string) {
  const id = newId();
  const structure = {
    frequency: "monthly",
    periodStart: null,
    rule: { kind: "last-day" },
  } as const;
  await owner
    .insertInto("payGroups")
    .values({
      id,
      legalEntityId,
      name,
      ...payDateStructureColumnsOf(structure),
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  await addChange(owner, {
    record: "pay-group",
    kind: "added",
    by: SYSTEM,
    before: null,
    after: payGroupChangeFields({
      id,
      version: 1,
      legalEntityId,
      name,
      ...structure,
      payrollProviderId: null,
      milestoneSetId: null,
      milestoneSet: "Default",
      archived: false,
    }),
  });
  return id;
}

/** The id of the first Pay group the Legal Entity `id` was added with. */
async function firstPayGroupOf(id: string) {
  const [first] = await data.listPayGroups(id);
  return first!.id;
}

describe("listChanges", () => {
  it("lists the Legal Entity's Changes and its Pay groups' as one, newest first, each saying whose", async () => {
    const id = await addLegalEntity("Merged GmbH");
    const first = await firstPayGroupOf(id);
    const salaried = await addPayGroup(id, "Salaried");
    await data.editLegalEntity(id, {
      legalName: "Merged AG",
      country: "DE",
      region: null,
      registrationNumber: null,
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
    });
    const weekly = await addPayGroup(id, "Weekly");

    const { changes, page, pages } = await data.listChanges(id);

    expect(
      changes.map(({ record, recordId, kind }) => [record, recordId, kind]),
    ).toEqual([
      ["pay-group", weekly, "added"],
      ["legal-entity", id, "edited"],
      ["pay-group", salaried, "added"],
      ["pay-group", first, "added"],
      ["legal-entity", id, "added"],
    ]);
    expect([page, pages]).toEqual([1, 1]);
  });

  it("never lists another Legal Entity's Pay groups' Changes", async () => {
    const id = await addLegalEntity("Own GmbH");
    const other = await addLegalEntity("Other GmbH");
    await addPayGroup(other, "Salaried");

    const { changes } = await data.listChanges(id);

    expect(changes.map(({ recordId }) => recordId)).toEqual([
      await firstPayGroupOf(id),
      id,
    ]);
  });

  it("pages the Changes together", async () => {
    const id = await addLegalEntity("Paged GmbH");
    await addPayGroup(id, "Salaried");
    await addPayGroup(id, "Weekly");

    const first = await data.listChanges(id, { size: 2 });
    const second = await data.listChanges(id, { page: 2, size: 2 });

    expect([first.pages, second.page]).toEqual([2, 2]);
    expect(second.changes.map(({ record }) => record)).toEqual([
      "pay-group",
      "legal-entity",
    ]);
  });
});
