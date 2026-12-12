// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { ukPayrollTeam } from "../test/operations-teams.ts";

// The cases Archive and restore Legal Entities and Archive an Account, so
// they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

/** The Legal Entity's own Changes, newest first, without its Pay groups'. */
async function ownChanges(id: string) {
  const { changes } = await data.listChanges(id);
  return { changes: changes.filter(({ record }) => record === "legal-entity") };
}

// Seeded: Recipher Ltd, Internal, and Brightside Homes, Inc., Brightside
// Homes'.
const recipherLtd = "01KJ4M8Z2B3W5Q6R7T8V9XYZA1";
const brightsideInc = "01KJK1WYRTYSDK9DYGNKH26GH0";
const brightside = "01KHA4R700G65WGGBC6TEJW7C0";

/** Adds an Internal Legal Entity, returning its id. */
async function add(legalName: string, registrationNumber: string | null) {
  const added = await data.addLegalEntity({
    belongsTo: "internal",
    legalName,
    country: "IT",
    region: null,
    registrationNumber,
    payrollProviderId: recipherPayroll,
    operationsTeamId: ukPayrollTeam,
    firstPayGroup: monthlyPayGroup,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

describe("archiveLegalEntity", () => {
  it("Archives it, by the User: it leaves the list but still opens, with an Archived Change", async () => {
    const id = await add("Archivable SpA", null);

    const archived = await data.archiveLegalEntity(id);

    expect(archived).toEqual({
      ok: true,
      value: expect.objectContaining({ id, archived: true }),
    });
    expect(await data.findLegalEntity(id)).toMatchObject({ archived: true });
    expect(
      (await data.searchLegalEntities("Archivable SpA")).legalEntities,
    ).toEqual([]);
    expect(
      (await data.searchLegalEntities("Archivable SpA", { archived: true }))
        .legalEntities,
    ).toEqual([expect.objectContaining({ id })]);
    const { changes } = await ownChanges(id);
    expect(changes[0]).toEqual(
      expect.objectContaining({
        kind: "archived",
        version: 2,
        by: alice,
        before: { archived: false },
        after: { archived: true },
      }),
    );
  });

  it("writes nothing and adds no Change for one already Archived", async () => {
    const id = await add("Twice Archived SpA", null);
    await data.archiveLegalEntity(id);

    expect(await data.archiveLegalEntity(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ id, archived: true }),
    });
    const { changes } = await ownChanges(id);
    expect(changes.map(({ kind, version }) => [kind, version])).toEqual([
      ["archived", 2],
      ["added", 1],
    ]);
  });

  it("is allowed, as is restoring, when the Account it belongs to is Archived", async () => {
    await owner
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", brightside)
      .execute();

    expect(await data.archiveLegalEntity(brightsideInc)).toMatchObject({
      ok: true,
      value: { archived: true, belongsTo: { archived: true } },
    });
    expect(await data.restoreLegalEntity(brightsideInc)).toMatchObject({
      ok: true,
      value: { archived: false },
    });
    expect(
      (await ownChanges(brightsideInc)).changes.map(({ kind }) => kind),
    ).toEqual(["restored", "archived", "added"]);
  });

  it("refuses an unknown or malformed id as not found", async () => {
    expect(await data.archiveLegalEntity("01KJZZZZZZZZZZZZZZZZZZZZZZ")).toEqual(
      { ok: false, failure: "notFound" },
    );
    expect(await data.archiveLegalEntity("nope")).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});

describe("restoreLegalEntity", () => {
  it("restores it to the list, by the User, with a Restored Change", async () => {
    const id = await add("Restorable SpA", null);
    await data.archiveLegalEntity(id);

    expect(await data.restoreLegalEntity(id)).toEqual({
      ok: true,
      value: expect.objectContaining({ id, archived: false }),
    });
    expect(
      (await data.searchLegalEntities("Restorable SpA")).legalEntities,
    ).toEqual([expect.objectContaining({ id })]);
    const { changes } = await ownChanges(id);
    expect(changes[0]).toEqual(
      expect.objectContaining({
        kind: "restored",
        version: 3,
        by: alice,
        before: { archived: true },
        after: { archived: false },
      }),
    );
  });

  it("writes nothing and adds no Change for one that isn't Archived", async () => {
    expect(await data.restoreLegalEntity(recipherLtd)).toEqual({
      ok: true,
      value: expect.objectContaining({ id: recipherLtd, archived: false }),
    });
    expect(
      (await ownChanges(recipherLtd)).changes.map(({ kind }) => kind),
    ).not.toContain("restored");
  });

  it("never clashes on registration number, which an Archived one still holds", async () => {
    const id = await add("Held Number SpA", "IT 0001");
    await data.archiveLegalEntity(id);

    expect(await data.restoreLegalEntity(id)).toMatchObject({
      ok: true,
      value: { registrationNumber: "IT 0001", archived: false },
    });
  });

  it("refuses an unknown id as not found", async () => {
    expect(await data.restoreLegalEntity("01KJZZZZZZZZZZZZZZZZZZZZZZ")).toEqual(
      { ok: false, failure: "notFound" },
    );
  });
});
