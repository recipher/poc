import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { retentionRole } from "./retention-role.ts";
import { seed } from "./seed.ts";

/** Service's database, for the `db:*` scripts and the test harness. */
export const service: LocalApp = {
  app: "service",
  migrations,
  seed,
  deleteRoles: [retentionRole],
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {},
    imports: {},
  },
};
