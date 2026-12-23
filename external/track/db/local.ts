import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * Track's database in the platform's shared `poc` container, for the `db:*`
 * scripts and the test harness: `track`, owned by the `track` role, which
 * Track connects to as `track_app`.
 */
export const track: LocalApp = {
  app: "track",
  migrations,
  seed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {},
    imports: {},
  },
};
