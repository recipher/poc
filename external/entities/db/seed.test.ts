// @vitest-environment node
import { runSeed, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { readHistory } from "@poc/history";
import { afterEach, describe, expect, it } from "vitest";

import { seed } from "./seed.ts";
import { seededAccounts } from "./seeded-accounts.ts";
import { seededLegalEntities } from "./seeded-legal-entities.ts";
import { seededPayrollProviders } from "./seeded-payroll-providers.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const seededAt = new Date("2026-01-01T00:00:00Z");

const legalEntities = () =>
  owner.selectFrom("legalEntities").selectAll().orderBy("id").execute();

const payGroups = () =>
  owner.selectFrom("payGroups").selectAll().orderBy("id").execute();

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
          payrollProviderId: "01KJ4M8Z2B3W5Q6R7T8V9PP001",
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
          payrollProviderId: "01KJ4M8Z2B3W5Q6R7T8V9PP003",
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
    const payGroupsBefore = await payGroups();

    await runSeed(owner, seed);

    expect(await legalEntities()).toEqual(before);
    expect(await payGroups()).toEqual(payGroupsBefore);
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it("gives every seeded Legal Entity an open Pay group, and a couple of them two", async () => {
    const rows = await payGroups();
    const counts = seededLegalEntities.map(
      ({ id }) =>
        rows.filter((row) => row.legalEntityId === id && !row.archived).length,
    );

    expect(Math.min(...counts)).toBe(1);
    expect(counts.filter((count) => count === 2)).toHaveLength(2);
    expect(Math.max(...counts)).toBe(2);
  });

  it("covers every Pay frequency and Pay date rule kind between them", async () => {
    const rows = await payGroups();

    expect(new Set(rows.map((row) => row.frequency))).toEqual(
      new Set([
        "weekly",
        "fortnightly",
        "four-weekly",
        "semi-monthly",
        "monthly",
      ]),
    );
    expect(new Set(rows.map((row) => row.ruleKind))).toEqual(
      new Set([
        "last-day",
        "days-before-end",
        "days-after-end",
        "weekday",
        "day-of-month",
      ]),
    );
  });

  it("gives each Pay group an Added Change by System, with its fields", async () => {
    const [payGroup] = await owner
      .selectFrom("payGroups")
      .selectAll()
      .where("legalEntityId", "=", recipherLtd)
      .where("frequency", "=", "monthly")
      .execute();
    const { changes } = await readHistory(owner, {
      record: "pay-group",
      id: payGroup!.id,
    });

    expect(payGroup).toMatchObject({
      version: 1,
      createdAt: seededAt,
      createdBy: SYSTEM,
      updatedAt: seededAt,
      updatedBy: SYSTEM,
    });
    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        by: SYSTEM,
        after: {
          legalEntityId: recipherLtd,
          name: payGroup!.name,
          frequency: "monthly",
          periodStart: null,
          rule: expect.objectContaining({ kind: payGroup!.ruleKind }),
          payrollProviderId: "legal-entity",
          archived: false,
        },
      }),
    ]);
  });

  it("adds a seeded Pay group that's missing, but none whose name its Legal Entity already uses", async () => {
    const seeded = await payGroups();
    // A stage whose backfill gave Recipher Ltd its own Pay group first,
    // named as one of its seeded ones.
    const recipherLtds = seeded.filter(
      (row) => row.legalEntityId === recipherLtd,
    );
    const ids = recipherLtds.map(({ id }) => id);
    await owner.deleteFrom("payGroups").where("id", "in", ids).execute();
    await owner.deleteFrom("history").where("recordId", "in", ids).execute();
    const [clashing, missing] = recipherLtds;
    await owner
      .insertInto("payGroups")
      .values({
        ...clashing!,
        id: "01KJ4M8Z2B3W5Q6R7T8V9XYZZZ",
        name: clashing!.name.toUpperCase(),
      })
      .execute();

    await runSeed(owner, seed);

    expect(
      (await payGroups())
        .filter((row) => row.legalEntityId === recipherLtd)
        .map(({ id }) => id)
        .sort(),
    ).toEqual(["01KJ4M8Z2B3W5Q6R7T8V9XYZZZ", missing!.id].sort());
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

describe("Entities' seeded Payroll providers", () => {
  const recipherPayroll = "01KJ4M8Z2B3W5Q6R7T8V9PP001";

  const payrollProviders = () =>
    owner.selectFrom("payrollProviders").selectAll().orderBy("id").execute();

  afterEach(async () => {
    await owner
      .updateTable("payrollProviders")
      .set({ name: "Recipher Payroll", archived: false, version: 1 })
      .where("id", "=", recipherPayroll)
      .execute();
  });

  it("holds Recipher's two Internal ones and three invented External ones, with fixed ULIDs, open, at version 1, by System", async () => {
    const rows = await payrollProviders();

    expect(
      rows.map(({ id, name, kind, country }) => ({ id, name, kind, country })),
    ).toEqual([
      {
        id: recipherPayroll,
        name: "Recipher Payroll",
        kind: "internal",
        country: "GB",
      },
      {
        id: "01KJ4M8Z2B3W5Q6R7T8V9PP002",
        name: "Recipher Payroll NL",
        kind: "internal",
        country: "NL",
      },
      {
        id: "01KJ4M8Z2B3W5Q6R7T8V9PP003",
        name: "Northgate Payroll Services",
        kind: "external",
        country: "GB",
      },
      {
        id: "01KJ4M8Z2B3W5Q6R7T8V9PP004",
        name: "Liffey Payroll Bureau",
        kind: "external",
        country: "IE",
      },
      {
        id: "01KJ4M8Z2B3W5Q6R7T8V9PP005",
        name: "Lohnwerk GmbH",
        kind: "external",
        country: "DE",
      },
    ]);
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

  it("gives each an Added Change by System, with its name, kind and Country", async () => {
    const { changes } = await readHistory(owner, {
      record: "payroll-provider",
      id: recipherPayroll,
    });

    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        by: SYSTEM,
        before: null,
        after: {
          name: "Recipher Payroll",
          kind: "internal",
          country: "GB",
          archived: false,
        },
      }),
    ]);
  });

  it("leaves one already there alone, changed or Archived, and changes nothing when run again", async () => {
    await owner
      .updateTable("payrollProviders")
      .set({ name: "Recipher Payroll UK", archived: true, version: 3 })
      .where("id", "=", recipherPayroll)
      .execute();
    const before = await payrollProviders();

    await runSeed(owner, seed);

    expect(await payrollProviders()).toEqual(before);
    const { changes } = await readHistory(owner, {
      record: "payroll-provider",
      id: recipherPayroll,
    });
    expect(changes).toHaveLength(1);
  });
});

describe("Entities' seeded Legal Entities' Payroll providers", () => {
  /** Recipher B.V., which Recipher Payroll NL runs. */
  const recipherBv = "01KJ4M8Z2B3W5Q6R7T8V9XYZA2";
  const recipherPayrollNl = "01KJ4M8Z2B3W5Q6R7T8V9PP002";

  afterEach(async () => {
    await owner
      .updateTable("legalEntities")
      .set({ payrollProviderId: recipherPayrollNl, version: 1 })
      .where("id", "=", recipherBv)
      .execute();
    await owner
      .deleteFrom("payrollProviders")
      .where("name", "=", "Unassigned")
      .execute();
  });

  it("gives every seeded Legal Entity a seeded Payroll provider", async () => {
    const seededIds = new Set(seededPayrollProviders.map(({ id }) => id));
    const rows = await legalEntities();

    for (const row of rows) {
      expect(seededIds).toContain(row.payrollProviderId);
    }
  });

  it("gives at least one a Payroll provider in another Country from its own", async () => {
    const countryOf = new Map(
      seededPayrollProviders.map(({ id, country }) => [id, country]),
    );
    const elsewhere = (await legalEntities()).filter(
      (row) => countryOf.get(row.payrollProviderId!) !== row.country,
    );

    expect(elsewhere.length).toBeGreaterThan(0);
  });

  it("moves a seeded Legal Entity the backfill put on Unassigned to its seeded Payroll provider", async () => {
    const unassigned = "01KJ4M8Z2B3W5Q6R7T8V9PPZZZ";
    await owner
      .insertInto("payrollProviders")
      .values({
        id: unassigned,
        name: "Unassigned",
        kind: "internal",
        country: "GB",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await owner
      .updateTable("legalEntities")
      .set({ payrollProviderId: unassigned })
      .where("id", "=", recipherBv)
      .execute();

    await runSeed(owner, seed);

    expect(
      await owner
        .selectFrom("legalEntities")
        .select(["payrollProviderId", "version"])
        .where("id", "=", recipherBv)
        .executeTakeFirstOrThrow(),
    ).toEqual({ payrollProviderId: recipherPayrollNl, version: 2 });
    const { changes } = await readHistory(owner, {
      record: "legal-entity",
      id: recipherBv,
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: SYSTEM,
      before: { payrollProviderId: unassigned },
      after: { payrollProviderId: recipherPayrollNl },
    });
  });
});

describe("Entities' seeded Pay groups' Payroll providers", () => {
  const recipherPayroll = "01KJ4M8Z2B3W5Q6R7T8V9PP001";
  const northgate = "01KJ4M8Z2B3W5Q6R7T8V9PP003";

  it("gives two their own seeded Payroll provider, another than their Legal Entity's, and leaves the rest following", async () => {
    const rows = await owner
      .selectFrom("payGroups")
      .innerJoin("legalEntities", "legalEntities.id", "payGroups.legalEntityId")
      .select([
        "legalEntities.legalName",
        "payGroups.name",
        "payGroups.payrollProviderId",
        "legalEntities.payrollProviderId as legalEntityPayrollProviderId",
      ])
      .where("payGroups.payrollProviderId", "is not", null)
      .orderBy("legalEntities.legalName")
      .execute();

    expect(rows).toEqual([
      {
        legalName: "Acme Construction Ltd",
        name: "Fortnightly site staff",
        payrollProviderId: recipherPayroll,
        legalEntityPayrollProviderId: northgate,
      },
      {
        legalName: "Recipher Ltd",
        name: "Weekly hourly",
        payrollProviderId: northgate,
        legalEntityPayrollProviderId: recipherPayroll,
      },
    ]);
  });

  it("records each one's own in its Added Change by id", async () => {
    const { id } = await owner
      .selectFrom("payGroups")
      .select("id")
      .where("legalEntityId", "=", recipherLtd)
      .where("name", "=", "Weekly hourly")
      .executeTakeFirstOrThrow();
    const { changes } = await readHistory(owner, { record: "pay-group", id });

    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        after: expect.objectContaining({ payrollProviderId: northgate }),
      }),
    ]);
  });
});
