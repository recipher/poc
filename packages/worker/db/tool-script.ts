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
import { runToolScript } from "@poc/tools/script";

import { createWorkerData } from "../app/data/workers.server.ts";
import { workerTools } from "../app/tools/index.ts";
import type { DB } from "./types.ts";

const db = createDb<DB>(appConnection("worker"), { max: 1 });

try {
  process.exitCode = await runToolScript({
    slug: "worker",
    tools: workerTools,
    argv: process.argv.slice(2),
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
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
