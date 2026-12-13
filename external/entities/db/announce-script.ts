// `npm run announce`: publishes one `Legal Entity announced` per Legal
// Entity, one `Pay group announced` per Pay group and one `Working week
// announced` per Working week to the stage's Bus
// (ADR 0045), under `sst shell`, which gives it the stage's
// `EntitiesDatabase` and `Bus` links, and runs it with your own AWS
// credentials, not the site's. It connects as `entities_app`. `PGHOST` (and
// `PGPORT`, 5432 by default) point it at a Session Manager port forward to a
// deployed stage's private cluster instead, over TLS without verifying, as
// the certificate names the cluster's host. See the README's "Refilling
// Copies of Legal Entities, Pay groups and Working weeks".
import { createDb } from "@poc/db";
import { eventBridgePublisher } from "@poc/events/server";
import { Resource } from "sst";

import { announceEntities } from "../app/data/announce.server.ts";
import type { DB } from "./types.ts";

const { PGHOST: host, PGPORT: port = "5432" } = process.env;
const database = Resource.EntitiesDatabase;
const db = createDb<DB>(
  host ? { ...database, host, port: Number(port), ssl: "no-verify" } : database,
  { max: 1 },
);
const bus = Resource.Bus.name;

try {
  const announced = await announceEntities(
    db,
    eventBridgePublisher(() => bus),
  );
  console.log(
    `Announced ${announced} Legal Entities, Pay groups and Working weeks on ${bus}, from ${database.database} on ${host ?? database.host}.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  console.error(
    "Run it again: a Legal Entity, Pay group or Working week announced twice changes nothing.",
  );
  process.exitCode = 1;
} finally {
  await db.destroy();
}
