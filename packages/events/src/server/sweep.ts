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
  /**
   * Whether the App's writers are paused: under Maintenance (ADR 0048),
   * `writerPaused("<app>")` from `@poc/auth/maintenance`.
   */
  paused?: () => Promise<boolean>;
}

/**
 * An `<App>OutboxSweep`'s Lambda handler: drains the App's outbox as
 * `<app>_app`, publishing what earlier drains left behind. A drain that
 * fails throws, so the run shows as failed; what it couldn't publish stays
 * for the next drain or sweep. While `paused`, it skips its run
 * (`unlessPaused`).
 */
export function sweepHandler<E extends BusEvent = OwningAppEvent>({
  connection,
  publisher,
  paused = async () => false,
}: SweepOptions<E>): () => Promise<void> {
  return unlessPaused(paused, async () => {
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
  });
}

/**
 * A scheduled sweep's Lambda handler that stands down under Maintenance
 * (ADR 0048): `sweep`, except that while `paused` (`writerPaused("<app>")`
 * from `@poc/auth/maintenance`) it skips its run, logged, and the outboxes
 * it drains keep their rows until the App reopens. For a sweep of more than
 * the Events outbox, such as Worker's, which writes its tuples to FGA too.
 */
export function unlessPaused(
  paused: () => Promise<boolean>,
  sweep: () => Promise<void>,
): () => Promise<void> {
  return async () => {
    if (await paused()) {
      console.log("Skipped the outbox sweep: the App is under Maintenance.");
      return;
    }
    await sweep();
  };
}
