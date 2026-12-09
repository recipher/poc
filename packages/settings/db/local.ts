import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/** Settings' database, for the `db:*` scripts and the test harness. */
export const settings: LocalApp = {
  app: "settings",
  migrations,
  seed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: { "email_changes.asked_by": "Author | null" },
    imports: { Author: "@poc/db#Author" },
  },
};
