// `ServiceSubscriber`'s Lambda handler: applies the Shell's Events from the
// stage's Bus to Service's database, as `service_app` (ADR 0037).
import { writerPaused } from "@poc/auth/maintenance";
import { createDb } from "@poc/db";
import { eventHandler, type EventBridgeEnvelope } from "@poc/events/server";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";
import type { DB } from "./types.ts";

let db: Kysely<DB> | undefined;

// Read once per container, so it keeps the switch's 30 s cache.
const paused = writerPaused("service");

/**
 * A `detail-type` it doesn't know yet, from a Shell a deploy ahead, is
 * logged and acknowledged before any connection is made. What `receive`
 * throws is retried, then dropped: Service has no dead-letter
 * queue, since losing a Page view is acceptable.
 */
const apply = eventHandler({
  receive: (event) => {
    // One connection per container, since each handles one Event at a
    // time. A paused cluster takes about 15 s to resume, inside the 30 s
    // timeout.
    db ??= createDb<DB>(Resource.ServiceDatabase, {
      max: 1,
      connectionTimeoutMillis: 25_000,
    });
    return receive(db, event);
  },
});

/**
 * Applies each Event, except while Service, or the suite, is under
 * Maintenance (ADR 0048): then it drops every Event, Page views and
 * `Session ended` alike, acknowledged without a connection. It has no queue
 * to hold them, and losing them is acceptable (ADR 0037).
 */
export async function handler(envelope: EventBridgeEnvelope): Promise<void> {
  if (await paused()) {
    console.log(
      `Dropped a ${envelope["detail-type"]}: Service is under Maintenance.`,
    );
    return;
  }
  await apply(envelope);
}
