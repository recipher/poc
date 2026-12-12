import type { LocalApp } from "@poc/db/local";
import { localWriter } from "@poc/fga/local";
import { drainTupleOutbox } from "@poc/fga/server";
import { fileURLToPath } from "node:url";

import { workerTuples } from "../app/data/worker-tuples.server.ts";
import { migrations } from "./migrations/index.ts";
import { localSeed } from "./seed.ts";

/**
 * Worker's database, for the `db:*` scripts and the test harness.
 * `db:migrate`, `db:seed` and e2e's rebuild drain its tuple outbox to the
 * local OpenFGA at once: `worker_e2e` to the `e2e` store, any other to
 * `dev`. The test harness's templates never drain.
 */
export const worker: LocalApp = {
  app: "worker",
  migrations,
  seed: localSeed,
  drain: (db, database) =>
    drainTupleOutbox(
      db,
      localWriter(database.endsWith("_e2e") ? "e2e" : "dev"),
      workerTuples,
    ),
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {
      "workers.status": "WorkerStatus",
      "workers.country": "Country",
      "workers.created_by": "Author",
      "workers.updated_by": "Author",
      "notes.author": "Author",
    },
    imports: {
      Author: "@poc/db#Author",
      Country: "@poc/ui/lib/countries#Country",
      WorkerStatus: "./values.ts#WorkerStatus",
    },
  },
};
