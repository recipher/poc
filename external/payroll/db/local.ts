import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * Payroll's database in the platform's shared `poc` container, for the `db:*`
 * scripts and the test harness: `payroll`, owned by the `payroll` role, which
 * Payroll connects to as `payroll_app`.
 */
export const payroll: LocalApp = {
  app: "payroll",
  migrations,
  seed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {},
    imports: {},
  },
};
