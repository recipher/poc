// @vitest-environment node
import { runSeed, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { readHistory } from "@poc/history";
import { afterEach, describe, expect, it } from "vitest";

import { seed } from "./seed.ts";
import { seededAccounts } from "./seeded-accounts.ts";
import { seededLegalEntities } from "./seeded-legal-entities.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const seededAt = new Date("2026-01-01T00:00:00Z");

const legalEntities = () =>
  owner.selectFrom("legalEntities").selectAll().orderBy("id").execute();

const recipherLtd = "01KJ4M8Z2B3W5Q6R7T8V9XYZA1";
/** Acme Construction Ltd, which belongs to Acme Construction. */
const acmeConstructionLtd = "01KJNQKN5K5CZ3Z8HHS8STQ9GN";

afterEach(async () => {
  await owner
    .updateTable("legalEntities")
    .set({ legalName: "Recipher Ltd", archived: false, version: 1 })
    .where("id", "=", recipherLtd)
    .execute();
  await owner.deleteFrom("outbox").execute();
});

describe("Entities' seed", () => {
  it("holds 12 Legal Entities, none Archived, at version 1, by System", async () => {
    const rows = await legalEntities();

    expect(rows).toHaveLength(12);
    for (const row of rows) {
      expect(row).toMatchObject({
        archived: false,
        version: 1,
        createdAt: seededAt,
        createdBy: SYSTEM,
        updatedAt: seededAt,
        updatedBy: SYSTEM,
      });
    }
  });

  it("holds 2 Internal ones, Recipher Ltd in GB and Recipher B.V. in NL", async () => {
    const internal = (await legalEntities())
      .filter((row) => row.accountId === null)
      .map(({ legalName, country }) => ({ legalName, country }));

    expect(internal).toEqual(
      expect.arrayContaining([
        { legalName: "Recipher Ltd", country: "GB" },
        { legalName: "Recipher B.V.", country: "NL" },
      ]),
    );
    expect(internal).toHaveLength(2);
  });

  it("gives Acme Construction 3, Harbour Property Group 2, Cobalt Facilities none and every other Account 1", async () => {
    const rows = await legalEntities();
    const counts = Object.fromEntries(
      seededAccounts.map(({ id, name }) => [
        name,
        rows.filter((row) => row.accountId === id).length,
      ]),
    );

    expect(counts).toEqual({
      "Acme Construction": 3,
      "Brightside Homes": 1,
      "Cobalt Facilities": 0,
      "Dunmore Estates": 1,
      "Evergreen Maintenance": 1,
      "Fairway Lettings": 1,
      "Granite & Co": 1,
      "Harbour Property Group": 2,
    });
  });

  it("gives each an added Change by System, Internal ones belonging to internal", async () => {
    const { changes } = await readHistory(owner, {
      record: "legal-entity",
      id: recipherLtd,
    });

    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        by: SYSTEM,
        after: {
          legalName: "Recipher Ltd",
          country: "GB",
          registrationNumber: "09876543",
          belongsTo: "internal",
          archived: false,
        },
      }),
    ]);
  });

  it("records whom the rest belong to, in their added Change, as the Account's id", async () => {
    const { changes } = await readHistory(owner, {
      record: "legal-entity",
      id: acmeConstructionLtd,
    });

    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        after: {
          legalName: "Acme Construction Ltd",
          country: "GB",
          registrationNumber: "04567812",
          belongsTo: "01KH2DJ200SHCYE5YWRWCEN6CD",
          archived: false,
        },
      }),
    ]);
  });

  it("puts a changed or Archived one back, announcing it", async () => {
    await owner
      .updateTable("legalEntities")
      .set({ legalName: "Renamed", archived: true })
      .where("id", "=", recipherLtd)
      .execute();

    await runSeed(owner, seed);

    expect(
      await owner
        .selectFrom("legalEntities")
        .select(["legalName", "archived", "version"])
        .where("id", "=", recipherLtd)
        .executeTakeFirstOrThrow(),
    ).toEqual({ legalName: "Recipher Ltd", archived: false, version: 2 });
    expect(
      await owner
        .selectFrom("outbox")
        .select(["source", "detailType"])
        .execute(),
    ).toEqual([{ source: "poc.entities", detailType: "Legal Entity changed" }]);
  });

  it("changes nothing when run again", async () => {
    const before = await legalEntities();

    await runSeed(owner, seed);

    expect(await legalEntities()).toEqual(before);
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it("holds a Copy of the platform's 8 seeded Accounts, by seedCopy", async () => {
    const copies = await owner
      .selectFrom("accountCopies")
      .selectAll()
      .orderBy("name")
      .execute();

    expect(copies).toHaveLength(8);
    expect(copies[0]).toEqual({
      id: "01KH2DJ200SHCYE5YWRWCEN6CD",
      name: "Acme Construction",
      country: "GB",
      archived: false,
      version: 1,
    });
  });

  it("gives every seeded Legal Entity a fixed ULID, and an Account's one a seeded Account", () => {
    const accountIds = new Set(seededAccounts.map(({ id }) => id));
    for (const entity of seededLegalEntities) {
      expect(entity.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
      if (entity.accountId !== null) {
        expect(accountIds).toContain(entity.accountId);
      }
    }
  });
});
