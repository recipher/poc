import type { Seed } from "@poc/db";
import { reseed, seedCopy } from "@poc/events/server";

import { seededAccounts } from "./seeded-accounts.ts";
import { seededLegalEntities } from "./seeded-legal-entities.ts";
import type { DB } from "./types.ts";

const seededAt = new Date("2026-01-01T00:00:00Z");

/**
 * Entities' seed, which `db:seed`, `db:reset`, the test harness and the
 * migrator off production run. A reseed is a write by System: it inserts a
 * missing seeded Legal Entity, puts back one that differs from the seed or
 * is Archived, bumping its `version` and announcing it, and leaves the
 * others exactly as they are. Then Entities' Copy of the platform's seeded
 * Accounts.
 */
export const seed: Seed<DB> = async (db) => {
  await reseed(db, {
    table: "legalEntities",
    rows: seededLegalEntities,
    seededAt,
  });
  await seedCopy(db, "accountCopies", seededAccounts);
};
