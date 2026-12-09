import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * Entities' database in the platform's shared `poc` container, for the
 * `db:*` scripts and the test harness: `entities`, owned by the `entities`
 * role, which Entities connects to as `entities_app`.
 */
export const entities: LocalApp = {
  app: "entities",
  migrations,
  seed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
  },
};
