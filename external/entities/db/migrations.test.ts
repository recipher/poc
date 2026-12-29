// @vitest-environment node
import { readdir } from "node:fs/promises";
import { type Author, newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { readHistory } from "@poc/history";
import { sql, type Kysely } from "kysely";
import { describe, expect, it } from "vitest";

import { migrations } from "./migrations/index.ts";
import { recipherPayroll } from "../app/test/payroll-providers.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

it("lists every migration in the folder in the index, and nothing else", async () => {
  const files = await readdir(new URL("./migrations", import.meta.url));
  const names = files
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .map((file) => file.replace(/\.ts$/, ""));

  expect(Object.keys(migrations).sort()).toEqual(names.sort());
});

describe("the Pay groups backfill", () => {
  const backfill = migrations["2026121005_backfill_pay_groups"]!;
  const alice = { id: "auth0|alice", name: "Alice", email: "a@example.com" };

  /** Adds a Legal Entity with no Pay group, as a server a deploy behind can. */
  async function addWithoutPayGroup(archived = false) {
    const id = newId();
    await owner
      .insertInto("legalEntities")
      .values({
        id,
        legalName: "Leftover Ltd",
        country: "GB",
        registrationNumber: null,
        accountId: null,
        payrollProviderId: recipherPayroll,
        archived,
        createdBy: alice,
        updatedBy: alice,
      })
      .execute();
    return id;
  }

  const payGroupsOf = (legalEntityId: string) =>
    owner
      .selectFrom("payGroups")
      .selectAll()
      .where("legalEntityId", "=", legalEntityId)
      .execute();

  it("gives each Legal Entity without a Pay group, Archived or not, a Monthly one paid on the last day of the period, by System", async () => {
    const leftover = await addWithoutPayGroup();
    const archived = await addWithoutPayGroup(true);

    await backfill.up(owner);

    for (const id of [leftover, archived]) {
      expect(await payGroupsOf(id)).toEqual([
        expect.objectContaining({
          id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
          name: "Monthly",
          frequency: "monthly",
          periodStart: null,
          ruleKind: "last-day",
          ruleDays: null,
          ruleWeekday: null,
          ruleWeekdayPlacement: null,
          ruleDay: null,
          ruleMonth: null,
          archived: false,
          version: 1,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        }),
      ]);
    }
  });

  it("records each one's Added Change by System, record kind pay-group", async () => {
    const leftover = await addWithoutPayGroup();

    await backfill.up(owner);

    const [payGroup] = await payGroupsOf(leftover);
    const { changes } = await readHistory(owner, {
      record: "pay-group",
      id: payGroup!.id,
    });
    expect(changes).toEqual([
      expect.objectContaining({
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        kind: "added",
        version: 1,
        by: SYSTEM,
        before: null,
        after: {
          legalEntityId: leftover,
          name: "Monthly",
          frequency: "monthly",
          periodStart: null,
          rule: { kind: "last-day" },
          archived: false,
        },
      }),
    ]);
  });

  it("leaves a Legal Entity that has a Pay group alone", async () => {
    const before = await owner
      .selectFrom("payGroups")
      .selectAll()
      .orderBy("id")
      .execute();
    const changes = await owner
      .selectFrom("history")
      .select("id")
      .orderBy("id")
      .execute();

    await backfill.up(owner);

    expect(
      await owner.selectFrom("payGroups").selectAll().orderBy("id").execute(),
    ).toEqual(before);
    expect(
      await owner.selectFrom("history").select("id").orderBy("id").execute(),
    ).toEqual(changes);
  });
});

/** Thrown to undo a case's transaction. */
class Rollback extends Error {}

/**
 * Runs `body` in a transaction it then undoes, so each case starts from
 * the seed and the Legal Entities the other cases added.
 */
async function rolledBack(body: (trx: Kysely<DB>) => Promise<void>) {
  await owner
    .transaction()
    .execute(async (trx) => {
      await body(trx);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

describe("the Operations team members migration", () => {
  const members = migrations["2026122800_create_operations_team_members"]!;

  it("enqueues every team there is already, Archived ones too, and can be undone", async () => {
    await rolledBack(async (trx) => {
      // The one after it uses its trigger functions.
      await migrations["2026122801_create_payroll_provider_members"]!.down!(
        trx,
      );
      await members.down!(trx);
      const teams = await trx
        .selectFrom("operationsTeams")
        .select("id")
        .orderBy("id")
        .execute();

      await members.up(trx);

      const queued = await trx
        .selectFrom("tupleOutbox")
        .select(["recordId", "after"])
        .orderBy("id")
        .execute();
      expect(teams.length).toBeGreaterThan(0);
      expect(queued).toEqual(
        teams.map(({ id }) => ({
          recordId: id,
          after: { type: "operations_team", members: [] },
        })),
      );
    });
  });
});

describe("the Payroll provider members migration", () => {
  const members = migrations["2026122801_create_payroll_provider_members"]!;

  it("enqueues every Payroll provider there is already, and can be undone", async () => {
    await rolledBack(async (trx) => {
      await members.down!(trx);
      const queued = trx
        .selectFrom("tupleOutbox")
        .select(["recordId", "after"])
        .orderBy("id");
      const others = await queued.execute();
      const providers = await trx
        .selectFrom("payrollProviders")
        .select("id")
        .orderBy("id")
        .execute();

      await members.up(trx);

      expect(providers.length).toBeGreaterThan(0);
      expect((await queued.execute()).slice(others.length)).toEqual(
        providers.map(({ id }) => ({
          recordId: id,
          after: { type: "payroll_provider", members: [] },
        })),
      );
    });
  });
});

describe("the Overseas basis migration", () => {
  const overseasBasis =
    migrations["2026122802_add_payroll_provider_overseas_basis"]!;
  /** Liffey Payroll Bureau, seeded, in Ireland. */
  const liffey = "01KJ4M8Z2B3W5Q6R7T8V9PP004";
  const basis = {
    overseasBasisKind: "idta",
    overseasBasisReference: "DPA-14",
    overseasBasisCountry: "IE",
    overseasBasisReviewDate: "2027-09-30",
  } as const;

  it("gives every Payroll provider none, and can be undone", async () => {
    await rolledBack(async (trx) => {
      await overseasBasis.down!(trx);
      await overseasBasis.up(trx);

      const kinds = await trx
        .selectFrom("payrollProviders")
        .select("overseasBasisKind as kind")
        .execute();
      expect(kinds.length).toBeGreaterThan(0);
      expect(kinds.every(({ kind }) => kind === null)).toBe(true);
    });
  });

  it.each([
    ["no reference, but for adequacy", { overseasBasisReference: null }],
    ["no note, for other", { overseasBasisKind: "other" }],
    ["no review date", { overseasBasisReviewDate: null }],
    ["the UK as its Country", { overseasBasisCountry: "GB" }],
    ["a note and no kind", { overseasBasisKind: null }],
  ] as const)("refuses one with %s", async (_, wrong) => {
    await rolledBack(async (trx) => {
      const set = (values: object) =>
        trx
          .updateTable("payrollProviders")
          .set(values)
          .where("id", "=", liffey)
          .execute();
      await set(basis);
      await expect(set({ ...basis, ...wrong })).rejects.toThrow(
        /payroll_providers_overseas_basis_check/,
      );
    });
  });
});

describe("the default Milestone sets", () => {
  const payDate = {
    name: "Pay date",
    side: "pay-date",
    days: 0,
    role: null,
    legalEntity: true,
    account: false,
    payrollProvider: false,
  };

  const defaults = (db: Kysely<DB>) =>
    db
      .selectFrom("milestoneSets")
      .selectAll()
      .where("isDefault", "=", true)
      .where("frequency", "is not", null)
      .orderBy("name")
      .execute();

  it("are sixteen, one per Pay frequency and kind, each named for them, by System", async () => {
    const sets = await defaults(owner);

    expect(
      sets.map(({ name, frequency, kind }) => [name, frequency, kind]),
    ).toEqual([
      ["Annually (external)", "annually", "external"],
      ["Annually (internal)", "annually", "internal"],
      ["Fortnightly (external)", "fortnightly", "external"],
      ["Fortnightly (internal)", "fortnightly", "internal"],
      ["Four-weekly (external)", "four-weekly", "external"],
      ["Four-weekly (internal)", "four-weekly", "internal"],
      ["Half-yearly (external)", "half-yearly", "external"],
      ["Half-yearly (internal)", "half-yearly", "internal"],
      ["Monthly (external)", "monthly", "external"],
      ["Monthly (internal)", "monthly", "internal"],
      ["Quarterly (external)", "quarterly", "external"],
      ["Quarterly (internal)", "quarterly", "internal"],
      ["Semi-monthly (external)", "semi-monthly", "external"],
      ["Semi-monthly (internal)", "semi-monthly", "internal"],
      ["Weekly (external)", "weekly", "external"],
      ["Weekly (internal)", "weekly", "internal"],
    ]);
    for (const set of sets) {
      expect(set).toEqual(
        expect.objectContaining({
          id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
          archived: false,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        }),
      );
    }
  });

  it("each have version 1, made by System, holding the Pay date alone", async () => {
    for (const set of await defaults(owner)) {
      // The seed adds each a version 2 of its Milestones.
      const versions = await owner
        .selectFrom("milestoneSetVersions")
        .selectAll()
        .where("milestoneSetId", "=", set.id)
        .where("number", "=", 1)
        .execute();
      expect(versions).toEqual([
        expect.objectContaining({
          number: 1,
          madeBy: SYSTEM,
          revertedFrom: null,
        }),
      ]);
      expect(
        await owner
          .selectFrom("milestones")
          .select([
            "name",
            "side",
            "days",
            "role",
            "legalEntity",
            "account",
            "payrollProvider",
          ])
          .where("versionId", "=", versions[0]!.id)
          .execute(),
      ).toEqual([payDate]);
    }
  });

  it("each have an Added Change by System, record kind milestone-set, naming version 1", async () => {
    const set = (await defaults(owner)).find(
      ({ name }) => name === "Fortnightly (external)",
    );

    const { changes } = await readHistory(owner, {
      record: "milestone-set",
      id: set!.id,
    });
    // Its first, before the seed's Edited one.
    expect(changes.filter(({ kind }) => kind === "added")).toEqual([
      expect.objectContaining({
        kind: "added",
        version: 1,
        by: SYSTEM,
        before: null,
        after: {
          name: "Fortnightly (external)",
          frequency: "fortnightly",
          kind: "external",
          default: true,
          archived: false,
          milestones: [payDate],
          milestoneSetVersion: 1,
        },
      }),
    ]);
  });

  it("for Quarterly, Half-yearly and Annually each have an Added Change by System, holding the Pay date with no Operations team", async () => {
    const set = (await defaults(owner)).find(
      ({ name }) => name === "Quarterly (internal)",
    );

    const { changes } = await readHistory(owner, {
      record: "milestone-set",
      id: set!.id,
    });
    expect(changes.filter(({ kind }) => kind === "added")).toEqual([
      expect.objectContaining({
        kind: "added",
        version: 1,
        by: SYSTEM,
        before: null,
        after: {
          name: "Quarterly (internal)",
          frequency: "quarterly",
          kind: "internal",
          default: true,
          archived: false,
          milestones: [{ ...payDate, operationsTeam: false }],
          milestoneSetVersion: 1,
        },
      }),
    ]);
  });

  it.each([
    ["2026121012_seed_default_milestone_sets"],
    ["2026121222_seed_more_default_milestone_sets"],
  ])(
    "are added by %s for a Pay frequency and kind only when they have no default",
    async (name) => {
      await rolledBack(async (trx) => {
        const before = await defaults(trx);

        await migrations[name]!.up(trx);

        expect(await defaults(trx)).toEqual(before);
      });
    },
  );

  it("for Quarterly are added in place of a missing default only", async () => {
    await rolledBack(async (trx) => {
      await trx
        .updateTable("milestoneSets")
        .set({ isDefault: false, name: "Old quarterly" })
        .where("name", "=", "Quarterly (external)")
        .execute();

      await migrations["2026121222_seed_more_default_milestone_sets"]!.up(trx);

      expect(
        (await defaults(trx))
          .filter(({ frequency }) => frequency === "quarterly")
          .map(({ name }) => name),
      ).toEqual(["Quarterly (external)", "Quarterly (internal)"]);
    });
  });
});

describe("the default Off-cycle milestone sets", () => {
  const seedOffCycle = migrations["2026121223_seed_off_cycle_milestone_sets"]!;
  const payDate = {
    name: "Pay date",
    side: "pay-date",
    days: 0,
    role: null,
    legalEntity: true,
    account: false,
    payrollProvider: false,
    operationsTeam: false,
  };

  const defaults = (db: Kysely<DB>) =>
    db
      .selectFrom("milestoneSets")
      .selectAll()
      .where("isDefault", "=", true)
      .where("frequency", "is", null)
      .orderBy("name")
      .execute();

  it("are two, Internal and External, each named for its kind, by System", async () => {
    const sets = await defaults(owner);

    expect(
      sets.map(({ name, frequency, kind }) => [name, frequency, kind]),
    ).toEqual([
      ["Off-cycle (external)", null, "external"],
      ["Off-cycle (internal)", null, "internal"],
    ]);
    for (const set of sets) {
      expect(set).toEqual(
        expect.objectContaining({
          id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
          archived: false,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        }),
      );
    }
  });

  it("each have version 1, made by System, holding the Pay date alone", async () => {
    for (const set of await defaults(owner)) {
      const versions = await owner
        .selectFrom("milestoneSetVersions")
        .selectAll()
        .where("milestoneSetId", "=", set.id)
        .where("number", "=", 1)
        .execute();
      expect(versions).toEqual([
        expect.objectContaining({ madeBy: SYSTEM, revertedFrom: null }),
      ]);
      expect(
        await owner
          .selectFrom("milestones")
          .select([
            "name",
            "side",
            "days",
            "role",
            "legalEntity",
            "account",
            "payrollProvider",
            "operationsTeam",
          ])
          .where("versionId", "=", versions[0]!.id)
          .execute(),
      ).toEqual([payDate]);
    }
  });

  it("each have an Added Change by System, record kind milestone-set, naming version 1", async () => {
    const [set] = await defaults(owner);

    const { changes } = await readHistory(owner, {
      record: "milestone-set",
      id: set!.id,
    });
    expect(changes.filter(({ kind }) => kind === "added")).toEqual([
      expect.objectContaining({
        version: 1,
        by: SYSTEM,
        before: null,
        after: {
          name: "Off-cycle (external)",
          frequency: null,
          kind: "external",
          default: true,
          archived: false,
          milestones: [payDate],
          milestoneSetVersion: 1,
        },
      }),
    ]);
  });

  it("are added for a kind only when the pool has no default of it", async () => {
    await rolledBack(async (trx) => {
      const before = await defaults(trx);

      await seedOffCycle.up(trx);

      expect(await defaults(trx)).toEqual(before);
    });
  });
});

describe("Entities' own Working weeks, which Holidays keeps now", () => {
  const seedWorkingWeeks = migrations["2026121016_seed_working_weeks"]!;
  const createCopies = migrations["2026122803_create_working_week_copies"]!;
  const drop = migrations["2026122901_drop_working_weeks"]!;

  /** Their table, as it was before it was dropped. */
  type OwnWorkingWeeks = {
    workingWeeks: {
      id: string;
      country: string;
      days: number[];
      removed: boolean;
      version: number;
      createdBy: Author;
      updatedBy: Author;
    };
  };
  type Before = DB & OwnWorkingWeeks;

  /**
   * Runs `body` as `rolledBack` does, against the schema from before they
   * were dropped, with the 13 seeded again.
   */
  const beforeDropped = (body: (trx: Kysely<Before>) => Promise<void>) =>
    rolledBack(async (trx) => {
      await drop.down!(trx);
      await seedWorkingWeeks.up(trx);
      await body(trx.withTables<OwnWorkingWeeks>());
    });

  const workingWeeks = (db: Kysely<Before>) =>
    db.selectFrom("workingWeeks").selectAll().orderBy("country").execute();

  const copies = (db: Kysely<DB>) =>
    db
      .selectFrom("workingWeekCopies")
      .select(["country", "days", "removed", "version"])
      .orderBy("country")
      .execute();

  const tableExists = async (db: Kysely<DB>) => {
    const { rows } = await sql<{ exists: boolean }>`
      select to_regclass('working_weeks') is not null as exists`.execute(db);
    return rows[0]!.exists;
  };

  it("are the 13 Countries timeanddate.com lists with other weeks, by System", async () => {
    await beforeDropped(async (trx) => {
      const rows = await workingWeeks(trx);

      expect(rows.map(({ country, days }) => [country, days])).toEqual([
        ["BD", [1, 2, 3, 4, 7]],
        ["BH", [1, 2, 3, 4, 7]],
        ["BN", [1, 2, 3, 4, 6]],
        ["EG", [1, 2, 3, 4, 7]],
        ["IL", [1, 2, 3, 4, 7]],
        ["IR", [1, 2, 3, 4, 6, 7]],
        ["JO", [1, 2, 3, 4, 7]],
        ["KW", [1, 2, 3, 4, 7]],
        ["NP", [1, 2, 3, 4, 5, 7]],
        ["OM", [1, 2, 3, 4, 7]],
        ["QA", [1, 2, 3, 4, 7]],
        ["SA", [1, 2, 3, 4, 7]],
        ["SY", [1, 2, 3, 4, 7]],
      ]);
      for (const row of rows) {
        expect(row).toEqual(
          expect.objectContaining({
            id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
            removed: false,
            version: 1,
            createdBy: SYSTEM,
            updatedBy: SYSTEM,
          }),
        );
      }
    });
  });

  it("each have an Added Change by System, record kind working-week", async () => {
    await beforeDropped(async (trx) => {
      const saudiArabia = (await workingWeeks(trx)).find(
        ({ country }) => country === "SA",
      )!;

      const { changes } = await readHistory(trx, {
        record: "working-week",
        id: saudiArabia.id,
      });
      expect(changes).toEqual([
        expect.objectContaining({
          kind: "added",
          version: 1,
          by: SYSTEM,
          before: null,
          after: { country: "SA", days: [1, 2, 3, 4, 7], removed: false },
        }),
      ]);
    });
  });

  it("are added only for Countries not already set", async () => {
    await beforeDropped(async (trx) => {
      const before = await workingWeeks(trx);

      await seedWorkingWeeks.up(trx);

      expect(await workingWeeks(trx)).toEqual(before);
    });
  });

  it("fill the Copy at version 0, edited and removed ones as they are, and stay as they were", async () => {
    await beforeDropped(async (trx) => {
      await createCopies.down!(trx);
      await trx
        .updateTable("workingWeeks")
        .set({ days: [1, 2, 3], version: 4 })
        .where("country", "=", "SA")
        .execute();
      await trx
        .updateTable("workingWeeks")
        .set({ days: [1, 2, 3, 4, 5], removed: true, version: 2 })
        .where("country", "=", "NP")
        .execute();
      const own = await workingWeeks(trx);

      await createCopies.up(trx);

      const held = await copies(trx);
      expect(held).toHaveLength(13);
      expect(held).toEqual(
        expect.arrayContaining([
          { country: "SA", days: [1, 2, 3], removed: false, version: 0 },
          { country: "NP", days: [1, 2, 3, 4, 5], removed: true, version: 0 },
          { country: "BN", days: [1, 2, 3, 4, 6], removed: false, version: 0 },
        ]),
      );
      // The server one deploy behind read and wrote these still.
      expect(await workingWeeks(trx)).toEqual(own);
    });
  });

  it("are dropped, leaving the Copy, their Changes and the Schedules' own as they were", async () => {
    expect(await tableExists(owner)).toBe(false);

    await beforeDropped(async (trx) => {
      const kept = async () => ({
        copies: await copies(trx),
        changes: await trx
          .selectFrom("history")
          .selectAll()
          .where("recordKind", "=", "working-week")
          .orderBy("id")
          .execute(),
        schedules: await trx
          .selectFrom("schedules")
          .select(["id", "workingWeeks"])
          .orderBy("id")
          .execute(),
      });
      const before = await kept();
      expect(before.copies).toHaveLength(13);
      expect(before.changes).not.toEqual([]);
      expect(before.schedules).not.toEqual([]);

      await drop.up(trx);

      expect(await tableExists(trx)).toBe(false);
      expect(await kept()).toEqual(before);
    });
  });
});

describe("the Legal Entities' Payroll providers backfill", () => {
  const backfill =
    migrations["2026121008_backfill_legal_entity_payroll_providers"]!;
  const alice = { id: "auth0|alice", name: "Alice", email: "a@example.com" };
  const requirePayrollProvider =
    migrations["2026121010_require_legal_entity_payroll_provider"]!;

  /**
   * Runs `body` as `rolledBack` does, against the schema the backfill ran
   * on: before a later migration required every Legal Entity's Payroll
   * provider.
   */
  const beforeRequired = (body: (trx: Kysely<DB>) => Promise<void>) =>
    rolledBack(async (trx) => {
      await requirePayrollProvider.down!(trx);
      await body(trx);
    });

  /**
   * Adds a Legal Entity with no Payroll provider in `db`, as a server a
   * deploy behind can.
   */
  async function addWithoutPayrollProvider(db: Kysely<DB>, archived = false) {
    const id = newId();
    await db
      .insertInto("legalEntities")
      .values({
        id,
        legalName: `Leftover ${id} Ltd`,
        country: "FR",
        registrationNumber: null,
        accountId: null,
        archived,
        createdBy: alice,
        updatedBy: alice,
        // None, which the schema allowed before `requirePayrollProvider`.
      } as never)
      .execute();
    return id;
  }

  /** Gives every Legal Entity in `db` without a Payroll provider one. */
  const assignEvery = (db: Kysely<DB>) =>
    db
      .updateTable("legalEntities")
      .set({ payrollProviderId: recipherPayroll })
      .where("payrollProviderId", "is", null)
      .execute();

  const unassigned = (db: Kysely<DB>) =>
    db
      .selectFrom("payrollProviders")
      .selectAll()
      .where("name", "=", "Unassigned")
      .execute();

  it("gives each Legal Entity without one, Archived or not, the one Internal Payroll provider Unassigned, in GB, by System", async () => {
    await beforeRequired(async (trx) => {
      await assignEvery(trx);
      const leftover = await addWithoutPayrollProvider(trx);
      const archived = await addWithoutPayrollProvider(trx, true);

      await backfill.up(trx);

      const payrollProviders = await unassigned(trx);
      expect(payrollProviders).toEqual([
        expect.objectContaining({
          id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
          name: "Unassigned",
          kind: "internal",
          country: "GB",
          archived: false,
          version: 1,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        }),
      ]);
      const legalEntities = await trx
        .selectFrom("legalEntities")
        .select(["id", "payrollProviderId", "version", "updatedBy"])
        .where("id", "in", [leftover, archived])
        .orderBy("id")
        .execute();
      // Not a write to the Legal Entity: its version and Author stay.
      expect(legalEntities).toEqual(
        [leftover, archived].sort().map((id) => ({
          id,
          payrollProviderId: payrollProviders[0]!.id,
          version: 1,
          updatedBy: alice,
        })),
      );
    });
  });

  it("records Unassigned's Added Change by System, record kind payroll-provider, and none for the Legal Entities, announcing nothing", async () => {
    await beforeRequired(async (trx) => {
      await assignEvery(trx);
      const leftover = await addWithoutPayrollProvider(trx);

      await backfill.up(trx);

      const [payrollProvider] = await unassigned(trx);
      const { changes } = await readHistory(trx, {
        record: "payroll-provider",
        id: payrollProvider!.id,
      });
      expect(changes).toEqual([
        expect.objectContaining({
          id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
          kind: "added",
          version: 1,
          by: SYSTEM,
          before: null,
          after: {
            name: "Unassigned",
            kind: "internal",
            country: "GB",
            archived: false,
          },
        }),
      ]);
      expect(
        (await readHistory(trx, { record: "legal-entity", id: leftover }))
          .changes,
      ).toEqual([]);
      expect(await trx.selectFrom("outbox").selectAll().execute()).toEqual([]);
    });
  });

  it("creates nothing, and changes nothing, when every Legal Entity has one", async () => {
    await beforeRequired(async (trx) => {
      await assignEvery(trx);
      const before = await trx
        .selectFrom("legalEntities")
        .selectAll()
        .orderBy("id")
        .execute();
      const changes = await trx
        .selectFrom("history")
        .select("id")
        .orderBy("id")
        .execute();

      await backfill.up(trx);

      expect(await unassigned(trx)).toEqual([]);
      expect(
        await trx
          .selectFrom("legalEntities")
          .selectAll()
          .orderBy("id")
          .execute(),
      ).toEqual(before);
      expect(
        await trx.selectFrom("history").select("id").orderBy("id").execute(),
      ).toEqual(changes);
    });
  });

  it("creates nothing on an empty database, as production's starts", async () => {
    await beforeRequired(async (trx) => {
      // The seed's Schedules, their Generations, Supplementary cycles
      // and Off-cycles, first.
      await trx.deleteFrom("schedules").execute();
      await trx.deleteFrom("generations").execute();
      await trx.deleteFrom("supplementaryCycles").execute();
      await trx.deleteFrom("offCycles").execute();
      await trx.deleteFrom("payGroups").execute();
      await trx.deleteFrom("legalEntities").execute();

      await backfill.up(trx);

      expect(await unassigned(trx)).toEqual([]);
    });
  });
});

describe("the Milestones' Operations team Party", () => {
  const addOperationsTeam =
    migrations["2026121202_add_milestone_operations_team"]!;

  it("is false on every existing Milestone, which keeps its other Parties", async () => {
    await rolledBack(async (trx) => {
      // The seed's Milestones the Operations team keeps alone first, as
      // the old check refuses them.
      await trx
        .deleteFrom("milestones")
        .where("operationsTeam", "=", true)
        .execute();
      await addOperationsTeam.down!(trx);
      const before = await trx
        .selectFrom("milestones")
        .selectAll()
        .orderBy("versionId")
        .orderBy("position")
        .execute();
      expect(before.length).toBeGreaterThan(0);

      await addOperationsTeam.up(trx);

      expect(
        await trx
          .selectFrom("milestones")
          .selectAll()
          .orderBy("versionId")
          .orderBy("position")
          .execute(),
      ).toEqual(before.map((each) => ({ ...each, operationsTeam: false })));
    });
  });
});

describe("Operations teams", () => {
  const alice = { id: "auth0|alice", name: "Alice", email: "a@example.com" };

  /** Adds an Operations team as the owner, returning it as stored. */
  const add = (
    db: Kysely<DB>,
    team: { name: string; country: "GB" | "IE"; region?: string | null },
  ) =>
    db
      .insertInto("operationsTeams")
      .values({ id: newId(), ...team, createdBy: alice, updatedBy: alice })
      .returningAll()
      .executeTakeFirstOrThrow();

  it("hold a name, a Country and an optional Region, open, at version 1", async () => {
    await rolledBack(async (trx) => {
      const team = await add(trx, {
        name: "Glasgow Payroll Team",
        country: "GB",
        region: "GB-SCT",
      });
      const another = await add(trx, {
        name: "Leeds Payroll Team",
        country: "GB",
      });

      expect(team).toMatchObject({
        name: "Glasgow Payroll Team",
        country: "GB",
        region: "GB-SCT",
        archived: false,
        version: 1,
        createdBy: alice,
        updatedBy: alice,
      });
      expect(another.region).toBeNull();
    });
  });

  it("refuse a name another holds, ignoring case, in any Country, Archived or not", async () => {
    await rolledBack(async (trx) => {
      await trx
        .insertInto("operationsTeams")
        .values({
          id: newId(),
          name: "Dublin Payroll Team",
          country: "IE",
          archived: true,
          createdBy: alice,
          updatedBy: alice,
        })
        .execute();

      await expect(
        add(trx, { name: "DUBLIN payroll team", country: "GB" }),
      ).rejects.toThrow(/operations_teams_name_key/);
    });
  });

  it("refuse a Region that isn't shaped as one", async () => {
    await rolledBack(async (trx) => {
      await expect(
        add(trx, { name: "Nowhere Team", country: "GB", region: "Scotland" }),
      ).rejects.toThrow(/operations_teams_region_check/);
    });
  });
});

describe("the Operations teams' Team kind", () => {
  const addKind = migrations["2026122902_add_operations_team_kind"]!;
  const alice = { id: "auth0|alice", name: "Alice", email: "a@example.com" };

  it("makes every existing team, Archived ones too, a Payroll team, which keeps its other fields", async () => {
    await rolledBack(async (trx) => {
      await addKind.down!(trx);
      await trx
        .updateTable("operationsTeams")
        .set({ archived: true })
        .where("name", "=", "Portugal Payroll Team")
        .execute();
      const read = () =>
        trx.selectFrom("operationsTeams").selectAll().orderBy("id").execute();
      const before = await read();
      expect(before.length).toBeGreaterThan(0);

      await addKind.up(trx);

      expect(await read()).toEqual(
        before.map((each) => ({ ...each, kind: "payroll" })),
      );
    });
  });

  it("makes a team added without one, as a server a deploy behind adds it, a Payroll team", async () => {
    await rolledBack(async (trx) => {
      const team = await trx
        .insertInto("operationsTeams")
        .values({
          id: newId(),
          name: "Belfast Payroll Team",
          country: "GB",
          createdBy: alice,
          updatedBy: alice,
        })
        .returning("kind")
        .executeTakeFirstOrThrow();

      expect(team.kind).toBe("payroll");
    });
  });

  it("is one of the five", async () => {
    await rolledBack(async (trx) => {
      const setKind = (kind: string) =>
        sql`update operations_teams set kind = ${kind}`.execute(trx);
      for (const kind of ["payroll", "hr", "finance", "onboarding", "account"])
        await setKind(kind);

      await expect(setKind("legal")).rejects.toThrow(
        /operations_teams_kind_check/,
      );
    });
  });
});

describe("the Legal Entities' Operations team", () => {
  const addOperationsTeam =
    migrations["2026121203_add_legal_entity_operations_team"]!;

  it("is null on every existing Legal Entity, which keeps its other fields", async () => {
    await rolledBack(async (trx) => {
      // The seed's Milestones the Operations team keeps alone first, as
      // the old check refuses them.
      await trx
        .deleteFrom("milestones")
        .where("operationsTeam", "=", true)
        .execute();
      await addOperationsTeam.down!(trx);
      const before = await trx
        .selectFrom("legalEntities")
        .selectAll()
        .orderBy("id")
        .execute();
      expect(before.length).toBeGreaterThan(0);

      await addOperationsTeam.up(trx);

      expect(
        await trx
          .selectFrom("legalEntities")
          .selectAll()
          .orderBy("id")
          .execute(),
      ).toEqual(before.map((each) => ({ ...each, operationsTeamId: null })));
    });
  });

  it("refuses a team there's none of", async () => {
    await rolledBack(async (trx) => {
      await expect(
        trx
          .updateTable("legalEntities")
          .set({ operationsTeamId: newId() })
          .execute(),
      ).rejects.toThrow(/legal_entities_operations_team_id_fkey/);
    });
  });
});
