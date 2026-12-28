import type { Seed } from "@poc/db";

import { seedCopies } from "./seed-copies.ts";
import { seedFileRequests } from "./seed-file-requests.ts";
import { seedTransfers } from "./seed-transfers.ts";
import type { DB } from "./types.ts";

/**
 * Files' seed on a deployed stage, which the migrator runs off production:
 * nothing. Worker's, Account's and Entities' `npm run announce` fill its
 * Copies from what those Apps hold there, which may not be their seeds.
 */
export const seed: Seed<DB> = async () => {};

/**
 * The tests' seed: without `localSeed`'s Transfers, so that a test's lists
 * hold what it sends, and nobody has been sent anything before.
 */
export const testSeed: Seed<DB> = async (db) => {
  await seedCopies(db);
  await seedFileRequests(db);
};

/**
 * Files' seed for a local database, Isolation and e2e, where no other App
 * need run beside it.
 */
export const localSeed: Seed<DB> = async (db) => {
  await testSeed(db);
  await seedTransfers(db);
};
