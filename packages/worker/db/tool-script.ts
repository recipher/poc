// `npm run tool`: runs one of Worker's Tools as a given User, without the
// Shell (`@poc/tools`' README, "Running a Tool by hand"):
//
//   npm run tool -w @poc/worker -- find_workers '{"query":"kenji"}' --as alice@example.com
//
// It reads the local `worker` database as `worker_app` and asks the local
// OpenFGA's `dev` store, so it needs `npm run db:dev` and `npm run fga:dev`
// to have run. It writes no Events and no tuples.
import { createDb } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { memoryPublisher } from "@poc/events/server";
import { fgaAsker, fgaReader } from "@poc/fga";
import { localLinks } from "@poc/fga/local";
import { toolScript } from "@poc/tools/script";

import { createWorkerData } from "../app/data/workers.server.ts";
import { workerTools } from "../app/tools/index.ts";
import type { DB } from "./types.ts";

const db = createDb<DB>(appConnection("worker"), { max: 1 });

await toolScript({
  slug: "worker",
  tools: workerTools,
  // Read once a Tool is run, so the usage needs no keys file.
  asker: (email) =>
    fgaAsker({ client: fgaReader(localLinks("dev").reader), email }),
  context: (user, asker) => ({
    // Tools only read: nothing is published, and no tuple written.
    workers: createWorkerData(db, user, memoryPublisher(), {
      write: async () => {},
    }),
    asker,
  }),
  close: () => db.destroy(),
});
