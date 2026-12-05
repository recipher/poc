import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { seed } from "./seed.ts";

/** Worker's database, for the `db:*` scripts and the test harness. */
export const worker: LocalApp = {
  app: "worker",
  migrations,
  seed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {
      "workers.status": "WorkerStatus",
      "workers.created_by": "Author",
      "workers.updated_by": "Author",
    },
    imports: {
      Author: "@poc/db#Author",
      WorkerStatus: "./values.ts#WorkerStatus",
    },
  },
};
