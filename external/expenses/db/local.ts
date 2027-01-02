import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * Expenses' database in the platform's shared `poc` container, for the `db:*`
 * scripts and the test harness: `expenses`, owned by the `expenses` role, which
 * Expenses connects to as `expenses_app`.
 */
export const expenses: LocalApp = {
  app: "expenses",
  migrations,
  seed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {},
    imports: {},
  },
};
