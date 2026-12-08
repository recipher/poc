import type { Seed } from "@poc/db";

import type { DB } from "./types.ts";

/**
 * Settings' seed: nothing. Its rows are each User's own, made as they use
 * Settings, so there are no fixtures to put back.
 */
export const seed: Seed<DB> = async () => {};
