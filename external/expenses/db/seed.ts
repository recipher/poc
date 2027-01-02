import type { Seed } from "@poc/db";

import type { DB } from "./types.ts";

/**
 * Expenses' seed, which the migrator runs off production, and `db:seed`
 * locally: nothing yet.
 */
export const seed: Seed<DB> = async () => {};
