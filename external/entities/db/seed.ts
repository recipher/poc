import type { Seed } from "@poc/db";

import type { DB } from "./types.ts";

/**
 * Entities' seed, which `db:seed`, `db:reset`, the test harness and the
 * migrator off production run. It holds nothing yet: Entities has no tables.
 */
export const seed: Seed<DB> = async () => {};
