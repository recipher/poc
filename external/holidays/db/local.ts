import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/**
 * Holidays' database in the platform's shared `poc` container, for the
 * `db:*` scripts and the test harness: `holidays`, owned by the `holidays`
 * role, which Holidays connects to as `holidays_app`.
 */
export const holidays: LocalApp = {
  app: "holidays",
  migrations,
  seed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {
      "holidays.country": "Country",
      "holidays.created_by": "Author",
      "holidays.updated_by": "Author",
    },
    imports: {
      Author: "@poc/db#Author",
      Country: "@poc/ui/lib/countries#Country",
    },
  },
};
