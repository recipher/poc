// `ServiceSubscriber`'s Lambda handler: applies the Shell's Events from the
// stage's Bus to Service's database, as `service_app` (ADR 0037).
import { createDb } from "@poc/db";
import { eventHandler } from "@poc/events/server";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";
import type { DB } from "./types.ts";

let db: Kysely<DB> | undefined;

/**
 * A `detail-type` it doesn't know yet, from a Shell a deploy ahead, is
 * logged and acknowledged before any connection is made. What `receive`
 * throws is retried, then dropped: Service has no dead-letter
 * queue, since losing a Page view is acceptable.
 */
export const handler = eventHandler({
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
