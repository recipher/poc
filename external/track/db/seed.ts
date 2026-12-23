import type { Seed } from "@poc/db";

import type { DB } from "./types.ts";

/**
 * Track's seed, which the migrator runs off production, and `db:seed`
 * locally: nothing yet. A Pay run reaches Track only from Entities' Events,
 * so seeding them is Entities' seeded Schedules, announced.
 */
export const seed: Seed<DB> = async () => {};
