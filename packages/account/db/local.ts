import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/** Account's database, for the `db:*` scripts and the test harness. */
export const account: LocalApp = {
  app: "account",
  migrations,
  seed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {
      "accounts.country": "Country",
      "accounts.plan": "Plan",
      "accounts.status": "AccountStatus",
      "accounts.created_by": "Author",
      "accounts.updated_by": "Author",
    },
    imports: {
      AccountStatus: "./values.ts#AccountStatus",
      Author: "@poc/db#Author",
      Country: "@poc/ui/lib/countries#Country",
      Plan: "./values.ts#Plan",
    },
  },
};
