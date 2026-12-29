import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { localSeed } from "./seed.ts";

export const home: LocalApp = {
  app: "home",
  migrations,
  seed: localSeed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {
      "pay_run_copies.milestones":
        "ColumnType<PayRunMilestone[], string, string>",
    },
    imports: { PayRunMilestone: "@poc/events#PayRunMilestone" },
  },
};
