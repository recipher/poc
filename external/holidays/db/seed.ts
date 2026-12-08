import type { Seed } from "@poc/db";

import type { DB } from "./types.ts";

/**
 * Holidays' seed, which `db:seed`, `db:reset`, the test harness and the
 * migrator off production run. It holds no Holidays and no Sync runs, on any
 * stage: they come from Sync and from Administrators, so a reseed never
 * fights either.
 */
export const seed: Seed<DB> = async () => {};
