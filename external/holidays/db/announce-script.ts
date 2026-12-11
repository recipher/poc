// `npm run announce`: publishes one `Holidays announced` per Country-year to
// the stage's Bus (ADR 0045, ADR 0055), under `sst shell`, which gives it
// the stage's `HolidaysDatabase` and `Bus` links and AWS credentials. It
// reads Holidays as `holidays_app`. `PGHOST` (and `PGPORT`, 5432 by default)
// point it at a Session Manager port forward to a deployed stage's private
// cluster instead, over TLS without verifying, as the certificate names the
// cluster's host. See the README's "Refilling Entities' Copy".
import { createDb } from "@poc/db";
import { eventBridgePublisher } from "@poc/events/server";
import { Resource } from "sst";

import { announceCountryYears } from "../app/data/announce.server.ts";
import type { DB } from "./types.ts";

const { PGHOST: host, PGPORT: port = "5432" } = process.env;
const database = Resource.HolidaysDatabase;
const db = createDb<DB>(
  host ? { ...database, host, port: Number(port), ssl: "no-verify" } : database,
  { max: 1 },
);
const bus = Resource.Bus.name;

try {
  const announced = await announceCountryYears(
    db,
    eventBridgePublisher(() => bus),
  );
  console.log(
    `Announced ${announced} Country-years on ${bus}, from ${database.database} on ${host ?? database.host}.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  console.error(
    "Run it again: a Country-year announced twice changes nothing.",
  );
  process.exitCode = 1;
} finally {
  await db.destroy();
}
