import { createDb, type Connection } from "@poc/db";

import type { BusEvent, OwningAppEvent } from "../index.ts";
import { drainOutbox } from "./outbox.ts";
import type { Publisher } from "./publisher.ts";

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

/** Skips a scheduled sweep while its App is under Maintenance (ADR 0048). */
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
