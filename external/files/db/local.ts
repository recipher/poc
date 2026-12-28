import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { localSeed } from "./seed.ts";

/**
 * Files' database in the platform's shared `poc` container, for the `db:*`
 * scripts and the test harness: `files`, owned by the `files` role, which
 * Files connects to as `files_app`.
 */
export const files: LocalApp = {
  app: "files",
  migrations,
  seed: localSeed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
  },
};
