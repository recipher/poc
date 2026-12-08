import type { Seed } from "@poc/db";

import type { DB } from "./types.ts";

/**
 * Service's seed: nothing. Its rows record what Users do, arriving as
 * Events, so there are no fixtures to put back.
 */
export const seed: Seed<DB> = async () => {};
