import { createDb, type Connection } from "@poc/db";

import type { BusEvent, OwningAppEvent } from "../index.ts";
import { drainOutbox } from "./outbox.ts";
import type { Publisher } from "./publisher.ts";

/** `E` is the Events the App's outbox holds: see `Publisher`. */
export interface SweepOptions<E extends BusEvent = OwningAppEvent> {
  /**
   * The App's `<App>Database` link, read on each run, not when the handler
   * is made: `() => Resource.AccountDatabase`.
   */
  connection: () => Connection;
  publisher: Publisher<E>;
}

/**
 * An `<App>OutboxSweep`'s Lambda handler: drains the App's outbox as
 * `<app>_app`, publishing what earlier drains left behind. A drain that
 * fails throws, so the run shows as failed; what it couldn't publish stays
 * for the next drain or sweep.
 */
export function sweepHandler<E extends BusEvent = OwningAppEvent>({
  connection,
  publisher,
}: SweepOptions<E>): () => Promise<void> {
  return async () => {
    // A paused cluster takes about 15 s to resume, inside the 30 s timeout.
    const db = createDb<{ outbox: unknown }>(connection(), {
      max: 1,
      connectionTimeoutMillis: 25_000,
    });
    try {
      await drainOutbox(db, publisher);
    } finally {
      await db.destroy();
    }
  };
}
