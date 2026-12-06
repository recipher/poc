import type { Seed } from "@poc/db";
import { reseed, seedCopy } from "@poc/events/server";
import { workers } from "@poc/worker/seed";

import { accounts } from "./seeded-accounts.ts";
import type { DB } from "./types.ts";

const seededAt = new Date("2026-01-01T00:00:00Z");

/**
 * Today's Accounts, ULIDs included, authored by System. A reseed is a write
 * by System: it inserts a missing Account, puts back one that differs from
 * the seed or is Archived, bumping its `version` and announcing it, and
 * leaves the others exactly as they are. Then Account's Copy of Worker's
 * seeded Workers.
 */
export const seed: Seed<DB> = async (db) => {
  await reseed(db, { table: "accounts", rows: accounts, seededAt });
  // Account's Copy of the Workers Worker seeds.
  await seedCopy(
    db,
    "workerCopies",
    workers.map(({ id, name, role, status, country, accountId }) => ({
      id,
      name,
      role,
      status,
      country,
      accountId,
    })),
  );
};
