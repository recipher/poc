import { SYSTEM, type Seed } from "@poc/db";
import { reseed, seedCopy } from "@poc/events/server";
import { addChange } from "@poc/history";
import type { Kysely } from "kysely";

import {
  payGroupChangeFields,
  payGroupColumns,
  payGroupOf,
  payDateStructureColumnsOf,
} from "../app/data/pay-groups.server.ts";
import {
  payrollProviderChangeFields,
  payrollProviderColumns,
} from "../app/data/payroll-providers.server.ts";
import { seededAccounts } from "./seeded-accounts.ts";
import { seededLegalEntities } from "./seeded-legal-entities.ts";
import { seededPayGroups } from "./seeded-pay-groups.ts";
import { seededPayrollProviders } from "./seeded-payroll-providers.ts";
import type { DB } from "./types.ts";

const seededAt = new Date("2026-01-01T00:00:00Z");

/**
 * Entities' seed, which `db:seed`, `db:reset`, the test harness and the
 * migrator off production run. A reseed is a write by System: it inserts a
 * missing seeded Legal Entity, puts back one that differs from the seed or
 * is Archived, bumping its `version` and announcing it, and leaves the
 * others exactly as they are. The seeded Payroll providers come first, so
 * a Legal Entity can use one, then the Legal Entities, then the seeded Pay
 * groups, and Entities' Copy of the platform's seeded Accounts.
 */
export const seed: Seed<DB> = async (db) => {
  await seedPayrollProviders(db);
  await reseed(db, {
    table: "legalEntities",
    rows: seededLegalEntities,
    seededAt,
  });
  await seedPayGroups(db);
  await seedCopy(db, "accountCopies", seededAccounts);
};

/**
 * Inserts each seeded Payroll provider that's missing, at version 1, by
 * System, with its Added Change, unless one of its name is already in its
 * Country. Payroll providers announce nothing, and one already there is
 * left exactly as it is, renamed or Archived.
 */
async function seedPayrollProviders(db: Kysely<DB>) {
  const inserted = await db
    .insertInto("payrollProviders")
    .values(
      seededPayrollProviders.map((provider) => ({
        ...provider,
        createdAt: seededAt,
        createdBy: SYSTEM,
        updatedAt: seededAt,
        updatedBy: SYSTEM,
      })),
    )
    // On its id, or its name within its Country.
    .onConflict((oc) => oc.doNothing())
    .returning([...payrollProviderColumns, "version"])
    .execute();
  for (const row of inserted) {
    await addChange(db, {
      record: "payroll-provider",
      kind: "added",
      by: SYSTEM,
      before: null,
      after: payrollProviderChangeFields(row),
    });
  }
}

/**
 * Inserts each seeded Pay group that's missing, at version 1, by System,
 * with its Added Change, unless its Legal Entity already has a Pay group of
 * its name, as the backfill gives a Legal Entity that was there before Pay
 * groups. Each follows its Legal Entity's Payroll provider, but for the
 * seeded ones that name their own. Pay groups announce nothing, and one
 * already there is left exactly as it is.
 */
async function seedPayGroups(db: Kysely<DB>) {
  const inserted = await db
    .insertInto("payGroups")
    .values(
      seededPayGroups.map(
        ({ id, legalEntityId, name, payrollProviderId, ...structure }) => ({
          id,
          legalEntityId,
          name,
          ...payDateStructureColumnsOf(structure),
          payrollProviderId: payrollProviderId ?? null,
          createdAt: seededAt,
          createdBy: SYSTEM,
          updatedAt: seededAt,
          updatedBy: SYSTEM,
        }),
      ),
    )
    // On its id, or its name within its Legal Entity.
    .onConflict((oc) => oc.doNothing())
    .returning([...payGroupColumns, "version"])
    .execute();
  for (const row of inserted) {
    await addChange(db, {
      record: "pay-group",
      kind: "added",
      by: SYSTEM,
      before: null,
      after: payGroupChangeFields({
        ...payGroupOf(row),
        version: row.version,
      }),
    });
  }
}
