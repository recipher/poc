// @vitest-environment node
import { runSeed, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { readHistory } from "@poc/history";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { createEntitiesData } from "../app/data/legal-entities.server.ts";
import { milestoneErrors } from "../app/lib/milestone-set-checks.ts";
import { payDateMilestone, poolOf } from "../app/lib/milestone-sets.ts";
import { removeAddedMilestoneSets } from "../app/test/milestone-sets.ts";
import { databaseSeededAt } from "../app/test/seeded-at.ts";
import { seed } from "./seed.ts";
import { seededAccounts } from "./seeded-accounts.ts";
import { seededCountryYears } from "./seeded-holiday-country-years.ts";
import { seededLegalEntities } from "./seeded-legal-entities.ts";
import { seededOperationsTeams } from "./seeded-operations-teams.ts";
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

// A reseed the day the database was seeded.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: databaseSeededAt });
});
afterAll(() => {
  vi.useRealTimers();
});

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
          region: null,
          registrationNumber: "09876543",
          payrollProviderId: "01KJ4M8Z2B3W5Q6R7T8V9PP001",
          operationsTeamId: "01KJ4M8Z2B3W5Q6R7T8V9TM001",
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
          region: null,
          registrationNumber: "04567812",
          payrollProviderId: "01KJ4M8Z2B3W5Q6R7T8V9PP003",
          operationsTeamId: "01KJ4M8Z2B3W5Q6R7T8V9TM001",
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

  it("announces one it puts back with its Closures and Worked Holidays, as its own writes do", async () => {
    /** Brightside Homes, Inc., which no other case here changes. */
    const brightside = "01KJK1WYRTYSDK9DYGNKH26GH0";
    const days = { createdBy: SYSTEM, legalEntityId: brightside };
    await owner
      .insertInto("closures")
      .values([
        { ...days, id: "01KJ0000000000000000000C02", date: "2027-01-15" },
        {
          ...days,
          id: "01KJ0000000000000000000C01",
          date: "2026-12-24",
          name: "Christmas Eve",
        },
      ])
      .execute();
    await owner
      .insertInto("workedHolidays")
      .values({ ...days, id: "01KJ0000000000000000000W01", date: "2026-12-26" })
      .execute();
    await owner
      .updateTable("legalEntities")
      .set({ legalName: "Renamed" })
      .where("id", "=", brightside)
      .execute();

    try {
      await runSeed(owner, seed);

      const [event] = await owner
        .selectFrom("outbox")
        .select("detail")
        .execute();
      expect(event!.detail).toMatchObject({
        legalEntity: {
          id: brightside,
          closures: [
            { date: "2026-12-24", name: "Christmas Eve" },
            { date: "2027-01-15", name: null },
          ],
          workedHolidays: [{ date: "2026-12-26" }],
        },
      });
    } finally {
      await owner
        .deleteFrom("closures")
        .where("legalEntityId", "=", brightside)
        .execute();
      await owner
        .deleteFrom("workedHolidays")
        .where("legalEntityId", "=", brightside)
        .execute();
    }
  });

  it("changes nothing when run again", async () => {
    const before = await legalEntities();
    const payGroupsBefore = await payGroups();

    await runSeed(owner, seed);

    expect(await legalEntities()).toEqual(before);
    expect(await payGroups()).toEqual(payGroupsBefore);
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it("gives every seeded Legal Entity an open Pay group, and three of them two", async () => {
    const rows = await payGroups();
    const counts = seededLegalEntities.map(
      ({ id }) =>
        rows.filter((row) => row.legalEntityId === id && !row.archived).length,
    );

    expect(Math.min(...counts)).toBe(1);
    expect(counts.filter((count) => count === 2)).toHaveLength(3);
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
    // Not Recipher Ltd's, whose Schedules' seed changes its Pay date rule.
    const [payGroup] = await owner
      .selectFrom("payGroups")
      .selectAll()
      .where("legalEntityId", "=", acmeConstructionLtd)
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
          legalEntityId: acmeConstructionLtd,
          name: payGroup!.name,
          frequency: "monthly",
          periodStart: null,
          rule: expect.objectContaining({ kind: payGroup!.ruleKind }),
          payrollProviderId: "legal-entity",
          milestoneSet: "Default",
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
    // Their seeded Schedules, Generations, Supplementary cycles and
    // Off-cycles, first.
    for (const table of [
      "schedules",
      "generations",
      "supplementaryCycles",
      "offCycles",
    ] as const) {
      await owner.deleteFrom(table).where("payGroupId", "in", ids).execute();
    }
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
      closures: [],
      workedHolidays: [],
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

  it("gives each an Added Change by System, with its name, kind, Country and Region", async () => {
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
          region: "GB-ENG",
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
      .set({
        legalName: "Recipher B.V.",
        payrollProviderId: recipherPayrollNl,
        version: 1,
      })
      .where("id", "=", recipherBv)
      .execute();
    // Its version goes back to 1, so its later Changes go too.
    await owner
      .deleteFrom("history")
      .where("recordId", "=", recipherBv)
      .where("version", ">", 1)
      .execute();
    await owner.deleteFrom("outbox").execute();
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
    // The Legal Entity Event carries its Payroll provider, so it's
    // announced, as for an Edit of only that.
    expect(
      await owner
        .selectFrom("outbox")
        .select(["detailType", "detail"])
        .execute(),
    ).toMatchObject([
      {
        detailType: "Legal Entity changed",
        detail: {
          legalEntity: { payrollProviderId: recipherPayrollNl, version: 2 },
          before: { payrollProviderId: unassigned },
        },
      },
    ]);
  });

  it("puts back one that differs in more, announcing it with its Payroll provider", async () => {
    const recipherPayroll = "01KJ4M8Z2B3W5Q6R7T8V9PP001";
    await owner
      .updateTable("legalEntities")
      .set({
        legalName: "Recipher Holland",
        payrollProviderId: recipherPayroll,
      })
      .where("id", "=", recipherBv)
      .execute();

    await runSeed(owner, seed);

    const events = await owner
      .selectFrom("outbox")
      .select(["detailType", "detail"])
      .execute();
    expect(events).toHaveLength(1);
    expect(events[0]!.detailType).toBe("Legal Entity changed");
    expect(events[0]!.detail).toMatchObject({
      legalEntity: {
        legalName: "Recipher B.V.",
        payrollProviderId: recipherPayrollNl,
        version: 2,
      },
      before: {
        legalName: "Recipher Holland",
        payrollProviderId: recipherPayroll,
      },
    });
    const { changes } = await readHistory(owner, {
      record: "legal-entity",
      id: recipherBv,
    });
    expect(changes[0]).toMatchObject({
      before: {
        legalName: "Recipher Holland",
        payrollProviderId: recipherPayroll,
      },
      after: {
        legalName: "Recipher B.V.",
        payrollProviderId: recipherPayrollNl,
      },
    });
  });
});

describe("Entities' seed on a stage with a Payroll provider of a seeded one's name", () => {
  const liffey = seededPayrollProviders.find(
    ({ name }) => name === "Liffey Payroll Bureau",
  )!;
  /** Acme Construction Ireland Ltd, which Liffey Payroll Bureau runs. */
  const acmeIreland = "01KJ8S8JD20R3NM8C9GS2AZFK5";
  /** The one an Administrator added, in Liffey's Country, by its name. */
  const handAdded = "01KJ4M8Z2B3W5Q6R7T8V9PPHND";

  const pointAcmeIrelandAt = (payrollProviderId: string) =>
    owner
      .updateTable("legalEntities")
      .set({ payrollProviderId })
      .where("id", "=", acmeIreland)
      .execute();

  afterEach(async () => {
    // Out of the way of the seeded one's name first.
    await owner
      .updateTable("payrollProviders")
      .set({ name: "Gone" })
      .where("id", "=", handAdded)
      .execute();
    await owner
      .insertInto("payrollProviders")
      .values({
        ...liffey,
        createdAt: seededAt,
        createdBy: SYSTEM,
        updatedAt: seededAt,
        updatedBy: SYSTEM,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
    await pointAcmeIrelandAt(liffey.id);
    await owner
      .deleteFrom("payrollProviders")
      .where("id", "=", handAdded)
      .execute();
  });

  it("points a seeded Legal Entity at the one holding its seeded Payroll provider's name, rather than failing", async () => {
    // Liffey Payroll Bureau, added by hand before the seed had it, under
    // another id: added under another name, then given Liffey's, ignoring
    // case, once the seeded one's gone.
    await owner
      .insertInto("payrollProviders")
      .values({
        id: handAdded,
        name: "Liffey Payroll Bureau (old)",
        kind: "external",
        country: "IE",
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();
    await pointAcmeIrelandAt(handAdded);
    await owner
      .deleteFrom("payrollProviders")
      .where("id", "=", liffey.id)
      .execute();
    await owner
      .updateTable("payrollProviders")
      .set({ name: "liffey payroll bureau" })
      .where("id", "=", handAdded)
      .execute();
    const before = await legalEntities();

    await runSeed(owner, seed);

    expect(await legalEntities()).toEqual(before);
    expect(
      await owner
        .selectFrom("payrollProviders")
        .select("id")
        .where("country", "=", "IE")
        .execute(),
    ).toEqual([{ id: handAdded }]);
  });
});

describe("Entities' seeded Pay groups' Payroll providers", () => {
  const recipherPayroll = "01KJ4M8Z2B3W5Q6R7T8V9PP001";
  const northgate = "01KJ4M8Z2B3W5Q6R7T8V9PP003";
  const lohnwerk = "01KJ4M8Z2B3W5Q6R7T8V9PP005";
  /** Recipher Ltd's Weekly hourly, which names Northgate Payroll Services. */
  const weeklyHourly = "01KJ4M8Z2B3W5Q6R7T8V9PG002";

  const weeklyHourlyRow = () =>
    owner
      .selectFrom("payGroups")
      .select(["payrollProviderId", "version", "updatedBy"])
      .where("id", "=", weeklyHourly)
      .executeTakeFirstOrThrow();

  afterEach(async () => {
    await owner
      .updateTable("payGroups")
      .set({ payrollProviderId: northgate, version: 1, updatedBy: SYSTEM })
      .where("id", "=", weeklyHourly)
      .execute();
    await owner
      .deleteFrom("history")
      .where("recordId", "=", weeklyHourly)
      .where("version", ">", 1)
      .execute();
  });

  it("gives a seeded Pay group already there that follows its Legal Entity its seeded Payroll provider, with an Edited Change by System", async () => {
    // A stage whose Pay group was seeded before Pay groups had one.
    await owner
      .updateTable("payGroups")
      .set({ payrollProviderId: null })
      .where("id", "=", weeklyHourly)
      .execute();

    await runSeed(owner, seed);

    expect(await weeklyHourlyRow()).toEqual({
      payrollProviderId: northgate,
      version: 2,
      updatedBy: SYSTEM,
    });
    const { changes } = await readHistory(owner, {
      record: "pay-group",
      id: weeklyHourly,
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: SYSTEM,
      before: { payrollProviderId: "legal-entity" },
      after: { payrollProviderId: northgate },
    });
  });

  it("leaves a seeded Pay group's own Payroll provider alone once an Administrator has chosen another", async () => {
    const alice = { id: "auth0|alice", name: "Alice", email: "a@x.test" };
    await owner
      .updateTable("payGroups")
      .set({ payrollProviderId: lohnwerk, version: 2, updatedBy: alice })
      .where("id", "=", weeklyHourly)
      .execute();

    await runSeed(owner, seed);

    expect(await weeklyHourlyRow()).toEqual({
      payrollProviderId: lohnwerk,
      version: 2,
      updatedBy: alice,
    });
  });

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

describe("Entities' seeded Copy of Holidays", () => {
  const nextYear = databaseSeededAt.getUTCFullYear() + 1;

  const held = () =>
    owner
      .selectFrom("holidayCountryYears")
      .selectAll()
      .orderBy("country")
      .orderBy("year")
      .execute();

  const heldOf = (country: string, year: number) =>
    owner
      .selectFrom("holidayCountryYears")
      .selectAll()
      .where("country", "=", country)
      .where("year", "=", year)
      .executeTakeFirst();

  afterEach(async () => {
    await owner
      .deleteFrom("holidayCountryYears")
      .where("version", ">", 0)
      .execute();
    await owner
      .deleteFrom("holidayCountryYears")
      .where("country", "=", "PT")
      .where("year", "=", nextYear)
      .execute();
    await runSeed(owner, seed);
  });

  it("holds the fixture's Country-years at version 0, but PT for next year", async () => {
    expect(await held()).toEqual(
      seededCountryYears
        .filter(({ country, year }) => !(country === "PT" && year === nextYear))
        .map((countryYear) => ({ ...countryYear, version: 0 })),
    );
  });

  it("takes out PT for next year that an earlier seed held, a year ago", async () => {
    await owner
      .insertInto("holidayCountryYears")
      .values({
        country: "PT",
        year: nextYear,
        version: 0,
        holidays: JSON.stringify([]),
      })
      .execute();

    await runSeed(owner, seed);

    expect(await heldOf("PT", nextYear)).toBeUndefined();
  });

  it("never rolls back a Country-year an Event moved past version 0", async () => {
    const real = [
      { name: "Christmas Day", date: `${nextYear}-12-25`, regions: [] },
    ];
    await owner
      .updateTable("holidayCountryYears")
      .set({ version: 1, holidays: JSON.stringify(real) })
      .where("country", "=", "GB")
      .where("year", "=", nextYear)
      .execute();
    await owner
      .insertInto("holidayCountryYears")
      .values({
        country: "PT",
        year: nextYear,
        version: 2,
        holidays: JSON.stringify(real),
      })
      .execute();

    await runSeed(owner, seed);

    expect(await heldOf("GB", nextYear)).toEqual({
      country: "GB",
      year: nextYear,
      version: 1,
      holidays: real,
    });
    expect(await heldOf("PT", nextYear)).toMatchObject({
      version: 2,
      holidays: real,
    });
  });
});

describe("Entities' seeded Regions", () => {
  it("gives Acme Construction (Scotland) Ltd the Region GB-SCT, and no other Legal Entity one", async () => {
    const withRegions = (await legalEntities())
      .filter((row) => row.region !== null)
      .map(({ legalName, region }) => ({ legalName, region }));

    expect(withRegions).toEqual([
      { legalName: "Acme Construction (Scotland) Ltd", region: "GB-SCT" },
    ]);
  });
});

describe("Entities' seeded Operations teams", () => {
  const ukPayrollTeam = "01KJ4M8Z2B3W5Q6R7T8V9TM001";

  const operationsTeams = () =>
    owner.selectFrom("operationsTeams").selectAll().orderBy("id").execute();

  afterEach(async () => {
    await owner
      .updateTable("operationsTeams")
      .set({ name: "UK Payroll Team", archived: false, version: 1 })
      .where("id", "=", ukPayrollTeam)
      .execute();
  });

  it("holds four Payroll teams, two in GB, one of them in Scotland, and one each in NL and PT, with fixed ULIDs, open, at version 1, by System", async () => {
    const rows = (await operationsTeams()).filter(
      ({ kind }) => kind === "payroll",
    );

    expect(
      rows.map(({ id, name, country, region }) => ({
        id,
        name,
        country,
        region,
      })),
    ).toEqual([
      {
        id: ukPayrollTeam,
        name: "UK Payroll Team",
        country: "GB",
        region: null,
      },
      {
        id: "01KJ4M8Z2B3W5Q6R7T8V9TM002",
        name: "Scotland Payroll Team",
        country: "GB",
        region: "GB-SCT",
      },
      {
        id: "01KJ4M8Z2B3W5Q6R7T8V9TM003",
        name: "Netherlands Payroll Team",
        country: "NL",
        region: null,
      },
      {
        id: "01KJ4M8Z2B3W5Q6R7T8V9TM004",
        name: "Portugal Payroll Team",
        country: "PT",
        region: null,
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

  it("holds an HR team and an Account team in GB, each with one member, added by System", async () => {
    const data = createEntitiesData(
      owner,
      SYSTEM,
      memoryPublisher<LegalEntityEvent>(),
    );
    const covering = (await operationsTeams()).filter(
      ({ kind }) => kind !== "payroll",
    );

    expect(
      await Promise.all(
        covering.map(async ({ id, name, kind, country, region }) => ({
          name,
          kind,
          country,
          region,
          members: await data.listOperationsTeamMembers(id),
        })),
      ),
    ).toEqual([
      {
        name: "UK HR Team",
        kind: "hr",
        country: "GB",
        region: null,
        members: [{ email: "helenward@recipher.co.uk" }],
      },
      {
        name: "UK Account Team",
        kind: "account",
        country: "GB",
        region: null,
        members: [{ email: "adamfrost@recipher.co.uk" }],
      },
    ]);
    const { changes } = await data.listOperationsTeamChanges(covering[0]!.id);
    expect(changes.map(({ kind, by }) => ({ kind, by }))).toEqual([
      { kind: "edited", by: SYSTEM },
      { kind: "added", by: SYSTEM },
    ]);
  });

  it("doesn't add back a seeded team's member who's been removed", async () => {
    const data = createEntitiesData(
      owner,
      SYSTEM,
      memoryPublisher<LegalEntityEvent>(),
      {
        ownDomains: ["recipher.co.uk"],
      },
    );
    const { id } = (await operationsTeams()).find(({ kind }) => kind === "hr")!;
    const [member] = await data.listOperationsTeamMembers(id);
    await data.removeOperationsTeamMember(id, member!.email);

    await runSeed(owner, seed);

    expect(await data.listOperationsTeamMembers(id)).toEqual([]);
    await data.addOperationsTeamMember(id, member!.email);
  });

  it("gives each an Added Change by System, with its name, Team kind, Country and Region", async () => {
    const { changes } = await readHistory(owner, {
      record: "operations-team",
      id: "01KJ4M8Z2B3W5Q6R7T8V9TM002",
    });

    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        by: SYSTEM,
        before: null,
        after: {
          name: "Scotland Payroll Team",
          kind: "payroll",
          country: "GB",
          region: "GB-SCT",
          archived: false,
        },
      }),
    ]);
  });

  it("leaves one already there alone, changed or Archived, and changes nothing when run again", async () => {
    await owner
      .updateTable("operationsTeams")
      .set({ name: "UK Payroll Team North", archived: true, version: 3 })
      .where("id", "=", ukPayrollTeam)
      .execute();
    const before = await operationsTeams();

    await runSeed(owner, seed);

    expect(await operationsTeams()).toEqual(before);
    const { changes } = await readHistory(owner, {
      record: "operations-team",
      id: ukPayrollTeam,
    });
    expect(changes).toHaveLength(1);
  });
});

describe("Entities' seeded Legal Entities' Operations teams", () => {
  /** Recipher B.V., which the Netherlands Payroll Team operates. */
  const recipherBv = "01KJ4M8Z2B3W5Q6R7T8V9XYZA2";
  const netherlandsPayrollTeam = "01KJ4M8Z2B3W5Q6R7T8V9TM003";
  const ukPayrollTeam = "01KJ4M8Z2B3W5Q6R7T8V9TM001";

  afterEach(async () => {
    await owner
      .updateTable("legalEntities")
      .set({ operationsTeamId: netherlandsPayrollTeam, version: 1 })
      .where("id", "=", recipherBv)
      .execute();
    // Its version goes back to 1, so its later Changes go too.
    await owner
      .deleteFrom("history")
      .where("recordId", "=", recipherBv)
      .where("version", ">", 1)
      .execute();
    await owner.deleteFrom("outbox").execute();
  });

  it("gives every seeded Legal Entity a seeded Operations team", async () => {
    const seededIds = new Set(seededOperationsTeams.map(({ id }) => id));

    for (const row of await legalEntities()) {
      expect(seededIds).toContain(row.operationsTeamId);
    }
  });

  it("has the Scotland Payroll Team operate Acme Construction (Scotland) Ltd, in its Region", async () => {
    const scotland = seededOperationsTeams.find(
      ({ region }) => region === "GB-SCT",
    )!;

    expect(
      (await legalEntities())
        .filter((row) => row.operationsTeamId === scotland.id)
        .map(({ legalName }) => legalName),
    ).toEqual(["Acme Construction (Scotland) Ltd"]);
  });

  it("puts back one whose team differs, recording and announcing it", async () => {
    await owner
      .updateTable("legalEntities")
      .set({ operationsTeamId: ukPayrollTeam })
      .where("id", "=", recipherBv)
      .execute();

    await runSeed(owner, seed);

    expect(
      await owner
        .selectFrom("legalEntities")
        .select(["operationsTeamId", "version"])
        .where("id", "=", recipherBv)
        .executeTakeFirstOrThrow(),
    ).toEqual({ operationsTeamId: netherlandsPayrollTeam, version: 2 });
    const { changes } = await readHistory(owner, {
      record: "legal-entity",
      id: recipherBv,
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: SYSTEM,
      before: { operationsTeamId: ukPayrollTeam },
      after: { operationsTeamId: netherlandsPayrollTeam },
    });
    expect(
      await owner
        .selectFrom("outbox")
        .select(["detailType", "detail"])
        .execute(),
    ).toMatchObject([
      {
        detailType: "Legal Entity changed",
        detail: {
          legalEntity: { operationsTeamId: netherlandsPayrollTeam },
          before: { operationsTeamId: ukPayrollTeam },
        },
      },
    ]);
  });
});

describe("Entities' seeded Milestones", () => {
  const data = createEntitiesData(
    owner,
    { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
    memoryPublisher<LegalEntityEvent>(),
  );

  afterEach(() => removeAddedMilestoneSets(owner));

  /** The eighteen defaults, the Off-cycle pool's two included, as the list gives them. */
  const defaults = async () =>
    (await data.searchMilestoneSets("", { size: 20 })).milestoneSets.filter(
      ({ isDefault }) => isDefault,
    );

  /** How many versions the Milestone sets have between them. */
  const versionCount = async () =>
    Number(
      (
        await owner
          .selectFrom("milestoneSetVersions")
          .select((eb) => eb.fn.countAll<string>().as("n"))
          .executeTakeFirstOrThrow()
      ).n,
    );

  it("gives each of the eighteen defaults a version 2 by System, over the migration's version 1 of the Pay date alone", async () => {
    const sets = await defaults();

    expect(sets).toHaveLength(18);
    for (const set of sets) {
      expect(set.latestVersion).toBe(2);
      const versions = await data.listMilestoneSetVersions(set.id);
      expect(
        versions.map(({ number, madeBy }) => ({ number, madeBy })),
      ).toEqual([
        { number: 2, madeBy: SYSTEM },
        { number: 1, madeBy: SYSTEM },
      ]);
      const first = await data.findMilestoneSetVersion(set.id, "1");
      expect(first!.version.milestones).toEqual([payDateMilestone]);
    }
  });

  it("gives Annually (external) a year-end bonus's work around the Pay date, its pool agreed a month ahead", async () => {
    const annual = (await defaults()).find(
      ({ name }) => name === "Annually (external)",
    )!;
    const { version } = (await data.findMilestoneSet(annual.id))!;

    expect(version.milestones.map(({ name, days }) => [name, days])).toEqual([
      ["Bonus pool agreed", 30],
      ["Variable pay cutoff", 5],
      ["Payroll run", 2],
      ["Approval", 2],
      ["Funding", 2],
      ["Pay date", 0],
      ["Payslips issued", 0],
      ["Journal posted", 2],
    ]);
  });

  it("gives the Off-cycle defaults Milestones on both sides of the Pay date, every gap within 31 days", async () => {
    const offCycle = (await defaults()).filter(
      ({ frequency }) => frequency === null,
    );

    expect(offCycle.map(({ name }) => name).sort()).toEqual([
      "Off-cycle (external)",
      "Off-cycle (internal)",
    ]);
    for (const set of offCycle) {
      const { version } = (await data.findMilestoneSet(set.id))!;
      expect(version.milestones.length).toBeGreaterThan(3);
      for (const { days } of version.milestones) {
        expect(days).toBeLessThanOrEqual(31);
      }
    }
  });

  it("gives Monthly (internal) a month's work around the Pay date", async () => {
    const monthly = (await defaults()).find(
      ({ name }) => name === "Monthly (internal)",
    )!;
    const { version } = (await data.findMilestoneSet(monthly.id))!;

    expect(
      version.milestones.map(({ name, side, role }) => ({ name, side, role })),
    ).toEqual([
      { name: "Variable pay cutoff", side: "before", role: "input-cutoff" },
      { name: "Payroll input deadline", side: "before", role: null },
      { name: "Payroll run", side: "before", role: null },
      { name: "Approval", side: "before", role: "payroll-approval" },
      { name: "Funding", side: "before", role: "funding-due" },
      { name: "Pay date", side: "pay-date", role: null },
      { name: "Payslips issued", side: "after", role: "payslips-issued" },
      { name: "Pension submission", side: "after", role: "pension-submission" },
      { name: "Tax filing", side: "after", role: "tax-filing" },
      { name: "Journal posted", side: "after", role: "journal-posted" },
      { name: "Reconciliation", side: "after", role: null },
    ]);
  });

  it("gives every default Milestones on both sides of the Pay date that pass the editor's own checks", async () => {
    for (const set of await defaults()) {
      const { version, frequency, kind } = (await data.findMilestoneSet(
        set.id,
      ))!;
      const sides = version.milestones.map(({ side }) => side);

      expect(sides).toContain("before");
      expect(sides).toContain("after");
      expect(
        milestoneErrors(
          version.milestones.map((milestone, index) => ({
            ...milestone,
            key: String(index),
            days: String(milestone.days),
            role: milestone.role ?? "none",
          })),
          poolOf(frequency),
          kind,
        ),
      ).toEqual({});
    }
  });

  it("has the Payroll provider run the External ones' payroll, with the Account among their Parties, and the Legal Entity the Internal ones'", async () => {
    for (const set of await defaults()) {
      const { version } = (await data.findMilestoneSet(set.id))!;
      const run = version.milestones.find(({ name }) => name === "Payroll run");
      const has = (party: "legalEntity" | "account" | "payrollProvider") =>
        version.milestones.some((milestone) => milestone[party]);

      if (set.kind === "external") {
        expect(run).toMatchObject({
          payrollProvider: true,
          legalEntity: false,
        });
        expect(has("account")).toBe(true);
      } else {
        expect(run).toMatchObject({ legalEntity: true });
      }
      expect(has("payrollProvider")).toBe(true);
    }
  });

  it("has the Operations team approve the payroll in every default, and keep no Milestone after the Pay date", async () => {
    for (const set of await defaults()) {
      const { version } = (await data.findMilestoneSet(set.id))!;
      const approval = version.milestones.find(
        ({ role }) => role === "payroll-approval",
      );
      const payDate = version.milestones.findIndex(
        ({ side }) => side === "pay-date",
      );

      expect(approval).toMatchObject({ operationsTeam: true });
      expect(
        version.milestones
          .slice(payDate + 1)
          .some(({ operationsTeam }) => operationsTeam),
      ).toBe(false);
    }
  });

  it("records each new version in an Edited Change by System, as an edit would", async () => {
    for (const set of await defaults()) {
      const { changes } = await data.listMilestoneSetChanges(set.id);

      expect(changes.map(({ kind }) => kind)).toEqual(["edited", "added"]);
      expect(changes[0]).toMatchObject({
        by: SYSTEM,
        before: { milestoneSetVersion: 1 },
        after: { milestoneSetVersion: 2 },
      });
    }
  });

  it("adds no version when run again", async () => {
    const before = await versionCount();

    await runSeed(owner, seed);

    expect(await versionCount()).toBe(before);
  });

  it("leaves a default an Administrator made alone, though it holds the Pay date alone", async () => {
    const added = await data.addMilestoneSet({
      name: "Weekly by hand",
      frequency: "weekly",
      kind: "internal",
      milestones: [payDateMilestone],
    });
    if (!added.ok) throw new Error("Couldn't add one");
    const { id } = added.value;
    expect((await data.makeMilestoneSetDefault(id)).ok).toBe(true);

    await runSeed(owner, seed);

    expect((await data.findMilestoneSet(id))!.version).toEqual({
      number: 1,
      milestones: [payDateMilestone],
    });
  });
});
