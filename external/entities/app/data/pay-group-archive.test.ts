// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import {
  createEntitiesData,
  type ArchivePayGroupResult,
} from "./legal-entities.server.ts";
import { payDateStructureColumnsOf } from "./pay-groups.server.ts";

// The cases add Legal Entities and Pay groups, and Archive and restore
// them, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<LegalEntityEvent>();
const data = createEntitiesData(db, alice, publisher);

/** Adds an Internal Legal Entity with no Pay group, returning its id. */
async function addLegalEntity(archived = false) {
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
      archived,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

/** Gives the Legal Entity a Monthly Pay group, returning its id. */
async function addPayGroup(
  legalEntityId: string,
  name: string,
  archived = false,
) {
  const id = newId();
  await owner
    .insertInto("payGroups")
    .values({
      id,
      legalEntityId,
      name,
      ...payDateStructureColumnsOf({
        frequency: "monthly",
        periodStart: null,
        rule: { kind: "last-day" },
      }),
      archived,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

/** Waits until `count` of this database's connections wait on a lock. */
async function waitingOnLocks(count: number) {
  await expect
    .poll(async () => {
      const { rows } = await sql<{ waiting: number }>`
        select count(distinct pid)::int as waiting from pg_locks
        where not granted and pid in (
          select pid from pg_stat_activity where datname = current_database()
        )`.execute(owner);
      return rows[0]!.waiting;
    })
    .toBe(count);
}

/** The Pay groups' Changes on the Legal Entity's Changes, newest first. */
async function payGroupChanges(legalEntityId: string) {
  const { changes } = await data.listChanges(legalEntityId);
  return changes.filter(({ record }) => record === "pay-group");
}

/** Which of the Legal Entity's Pay groups are Archived, by name. */
async function archivedByName(legalEntityId: string) {
  return Object.fromEntries(
    (await data.listPayGroups(legalEntityId)).map(({ name, archived }) => [
      name,
      archived,
    ]),
  );
}

describe("archivePayGroup", () => {
  it("Archives it, by the User, with an Archived Change, leaving it listed last", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly");

    const archived = await data.archivePayGroup(id, monthly);

    expect(archived).toEqual({
      ok: true,
      value: expect.objectContaining({ id: monthly, archived: true }),
    });
    expect((await data.listPayGroups(id)).map(({ name }) => name)).toEqual([
      "Weekly",
      "Monthly",
    ]);
    expect(await payGroupChanges(id)).toEqual([
      expect.objectContaining({
        record: "pay-group",
        recordId: monthly,
        kind: "archived",
        version: 2,
        by: alice,
        before: { archived: false },
        after: { archived: true },
      }),
    ]);
  });

  it("refuses the last open Pay group, writing nothing", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Old", true);

    expect(await data.archivePayGroup(id, monthly)).toEqual({
      ok: false,
      failure: "lastOpenPayGroup",
    });
    expect(await archivedByName(id)).toEqual({ Monthly: false, Old: true });
    expect(await payGroupChanges(id)).toEqual([]);
  });

  it("never leaves none open when two are Archived at once", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    const weekly = await addPayGroup(id, "Weekly");

    // Both Pay groups' rows held, so neither Archive commits until both
    // are under way.
    let archiving: Promise<ArchivePayGroupResult[]> | undefined;
    await owner.transaction().execute(async (trx) => {
      await trx
        .selectFrom("payGroups")
        .select("id")
        .where("legalEntityId", "=", id)
        .forUpdate()
        .execute();
      archiving = Promise.all([
        data.archivePayGroup(id, monthly),
        data.archivePayGroup(id, weekly),
      ]);
      await waitingOnLocks(2);
    });
    const results = await archiving!;

    expect(results.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(results).toContainEqual({
      ok: false,
      failure: "lastOpenPayGroup",
    });
    expect(
      (await data.listPayGroups(id)).filter(({ archived }) => !archived),
    ).toHaveLength(1);
    expect(await payGroupChanges(id)).toHaveLength(1);
  });

  it("writes nothing and adds no Change for one already Archived", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    const old = await addPayGroup(id, "Old", true);

    expect(await data.archivePayGroup(id, old)).toEqual({
      ok: true,
      value: expect.objectContaining({ id: old, archived: true }),
    });
    expect(await payGroupChanges(id)).toEqual([]);
  });

  it("refuses an Archived Legal Entity's Pay groups", async () => {
    const id = await addLegalEntity(true);
    const monthly = await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly");

    expect(await data.archivePayGroup(id, monthly)).toEqual({
      ok: false,
      failure: "archived",
    });
    expect(await archivedByName(id)).toEqual({ Monthly: false, Weekly: false });
  });

  it("refuses an unknown Legal Entity, an unknown Pay group, another Legal Entity's, and malformed ids as not found", async () => {
    const id = await addLegalEntity();
    const ours = await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly");
    const other = await addLegalEntity();
    const theirs = await addPayGroup(other, "Theirs");
    await addPayGroup(other, "Theirs too");
    const notFound = { ok: false, failure: "notFound" };

    expect(await data.archivePayGroup(id, theirs)).toEqual(notFound);
    expect(await data.archivePayGroup(id, newId())).toEqual(notFound);
    expect(await data.archivePayGroup(newId(), ours)).toEqual(notFound);
    expect(await data.archivePayGroup("nope", ours)).toEqual(notFound);
    expect(await data.archivePayGroup(id, "nope")).toEqual(notFound);
    expect(await archivedByName(other)).toEqual({
      Theirs: false,
      "Theirs too": false,
    });
  });

  it("announces nothing", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Weekly");
    const before = publisher.published.length;

    await data.archivePayGroup(id, monthly);
    await data.restorePayGroup(id, monthly);

    expect(publisher.published).toHaveLength(before);
  });
});

describe("restorePayGroup", () => {
  it("restores it, by the User, with a Restored Change, never clashing on its name", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    const old = await addPayGroup(id, "Old", true);

    expect(await data.restorePayGroup(id, old)).toEqual({
      ok: true,
      value: expect.objectContaining({ id: old, name: "Old", archived: false }),
    });
    expect(await archivedByName(id)).toEqual({ Monthly: false, Old: false });
    expect(await payGroupChanges(id)).toEqual([
      expect.objectContaining({
        recordId: old,
        kind: "restored",
        version: 2,
        by: alice,
        before: { archived: true },
        after: { archived: false },
      }),
    ]);
  });

  it("writes nothing and adds no Change for one that isn't Archived", async () => {
    const id = await addLegalEntity();
    const monthly = await addPayGroup(id, "Monthly");

    expect(await data.restorePayGroup(id, monthly)).toEqual({
      ok: true,
      value: expect.objectContaining({ id: monthly, archived: false }),
    });
    expect(await payGroupChanges(id)).toEqual([]);
  });

  it("refuses an Archived Legal Entity's Pay groups", async () => {
    const id = await addLegalEntity(true);
    const old = await addPayGroup(id, "Old", true);

    expect(await data.restorePayGroup(id, old)).toEqual({
      ok: false,
      failure: "archived",
    });
  });

  it("refuses another Legal Entity's Pay group as not found", async () => {
    const id = await addLegalEntity();
    const other = await addLegalEntity();
    const theirs = await addPayGroup(other, "Theirs", true);

    expect(await data.restorePayGroup(id, theirs)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});

describe("archiving and restoring a Legal Entity", () => {
  it("leaves its Pay groups as they were", async () => {
    const id = await addLegalEntity();
    await addPayGroup(id, "Monthly");
    await addPayGroup(id, "Old", true);

    await data.archiveLegalEntity(id);
    expect(await archivedByName(id)).toEqual({ Monthly: false, Old: true });
    await data.restoreLegalEntity(id);

    expect(await archivedByName(id)).toEqual({ Monthly: false, Old: true });
    expect(await payGroupChanges(id)).toEqual([]);
  });
});
