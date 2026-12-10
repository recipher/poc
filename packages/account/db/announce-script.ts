// `npm run announce`: publishes one `Account announced` per Account to the
// stage's Bus (ADR 0045), under `sst shell`, which gives it the stage's
// `AccountDatabase` and `Bus` links and AWS credentials. It reads Accounts as
// `account_app`. `PGHOST` (and `PGPORT`, 5432 by default) point it at a
// Session Manager port forward to a deployed stage's private cluster
// instead, over TLS without verifying, as the certificate names the
// cluster's host. See the README's "Refilling Copies of Accounts".
import { createDb } from "@poc/db";
import { eventBridgePublisher } from "@poc/events/server";
import { Resource } from "sst";

import { announceAccounts } from "../app/data/announce.server.ts";
import type { DB } from "./types.ts";

const { PGHOST: host, PGPORT: port = "5432" } = process.env;
const database = Resource.AccountDatabase;
const db = createDb<DB>(
  host ? { ...database, host, port: Number(port), ssl: "no-verify" } : database,
  { max: 1 },
);
const bus = Resource.Bus.name;

try {
  const announced = await announceAccounts(
    db,
    eventBridgePublisher(() => bus),
  );
  console.log(
    `Announced ${announced} Accounts on ${bus}, from ${database.database} on ${host ?? database.host}.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  console.error("Run it again: an Account announced twice changes nothing.");
  process.exitCode = 1;
} finally {
  await db.destroy();
}
