// `npm run announce`: publishes one `Holidays announced` per Country-year
// and one `Working week announced` per Working week to the stage's Bus (ADR
// 0045, ADR 0055, ADR 0122), under `sst shell`, which gives it
// the stage's `HolidaysDatabase` and `Bus` links and AWS credentials. It
// connects as `holidays_app`. `PGHOST` (and `PGPORT`, 5432 by default)
// point it at a Session Manager port forward to a deployed stage's private
// cluster instead, over TLS without verifying, as the certificate names the
// cluster's host. See the README's "Refilling the Copies".
import { createDb } from "@poc/db";
import { eventBridgePublisher } from "@poc/events/server";
import { Resource } from "sst";

import { announceHolidays } from "../app/data/announce.server.ts";
import type { DB } from "./types.ts";

const { PGHOST: host, PGPORT: port = "5432" } = process.env;
const database = Resource.HolidaysDatabase;
const db = createDb<DB>(
  host ? { ...database, host, port: Number(port), ssl: "no-verify" } : database,
  { max: 1 },
);
const bus = Resource.Bus.name;

try {
  const { countryYears, workingWeeks } = await announceHolidays(
    db,
    eventBridgePublisher(() => bus),
  );
  console.log(
    `Announced ${countryYears} Country-years and ${workingWeeks} Working weeks on ${bus}, from ${database.database} on ${host ?? database.host}.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  console.error(
    "Run it again: a Country-year or Working week announced twice changes nothing.",
  );
  process.exitCode = 1;
} finally {
  await db.destroy();
}
