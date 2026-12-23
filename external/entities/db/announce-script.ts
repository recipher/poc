// `npm run announce`: publishes one `… announced` per Legal Entity, Pay
// group, Working week, Operations team, Payroll provider, Supplementary
// cycle and Off-cycle, and one `Schedule announced` per Live Schedule, to
// the stage's Bus (ADR 0045), under `sst shell`, which gives it the stage's
// `EntitiesDatabase` and `Bus` links, and runs it with your own AWS
// credentials, not the site's. `npm run announce -- --schedules-from
// 2027-01-01` announces only the Live Schedules paid on or after that day,
// and every other record as ever. It connects as `entities_app`. `PGHOST`
// (and `PGPORT`, 5432 by default) point it at a Session Manager port
// forward to a deployed stage's private cluster instead, over TLS without
// verifying, as the certificate names the cluster's host. See the README's
// "Refilling Copies of Entities' records".
import { createDb } from "@poc/db";
import { eventBridgePublisher } from "@poc/events/server";
import { Resource } from "sst";

import {
  announceEntities,
  announceOptionsOf,
} from "../app/data/announce.server.ts";
import type { DB } from "./types.ts";

let options;
try {
  options = announceOptionsOf(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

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
    options,
  );
  console.log(
    `Announced ${announced} Legal Entities, Pay groups, Working weeks, Operations teams, Payroll providers, Supplementary cycles, Off-cycles and Live Schedules${options.schedulesFrom ? ` (Schedules paid from ${options.schedulesFrom})` : ""} on ${bus}, from ${database.database} on ${host ?? database.host}.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  console.error(
    "Run it again: a record or Live Schedule announced twice changes nothing.",
  );
  process.exitCode = 1;
} finally {
  await db.destroy();
}
