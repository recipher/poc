// `npm run announce`: publishes one `Worker announced` per Worker to the
// stage's Bus (ADR 0045), under `sst shell`, which gives it the stage's
// `WorkerDatabase` and `Bus` links and AWS credentials. It reads Workers as
// `worker_app`. `PGHOST` (and `PGPORT`, 5432 by default) point it at a
// Session Manager port forward to a deployed stage's private cluster
// instead, over TLS without verifying, as the certificate names the
// cluster's host. See the README's "Refilling Copies of Workers".
import { createDb } from "@poc/db";
import { eventBridgePublisher } from "@poc/events/server";
import { Resource } from "sst";

import { announceWorkers } from "../app/data/announce.server.ts";
import type { DB } from "./types.ts";

const { PGHOST: host, PGPORT: port = "5432" } = process.env;
const database = Resource.WorkerDatabase;
const db = createDb<DB>(
  host ? { ...database, host, port: Number(port), ssl: "no-verify" } : database,
  { max: 1 },
);
const bus = Resource.Bus.name;

try {
  const announced = await announceWorkers(
    db,
    eventBridgePublisher(() => bus),
  );
  console.log(
    `Announced ${announced} Workers on ${bus}, from ${database.database} on ${host ?? database.host}.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  console.error("Run it again: a Worker announced twice changes nothing.");
  process.exitCode = 1;
} finally {
  await db.destroy();
}
